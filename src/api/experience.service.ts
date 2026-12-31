import { Injectable } from '@nestjs/common';
import { GameService, json, object } from './game.service';
import * as Schemas from './schemas';
import type { Viewer } from '../domain/permissions';
import { activeSessionId } from '../domain/sessions';
import { fail } from '../common/errors';

@Injectable()
export class ExperienceService {
  constructor(private readonly game: GameService) {}

  async history(characterId: string, user: Viewer) {
    const { c: character } = await this.game.character(characterId, user);
    const [items, totals] = await Promise.all([
      this.game.db.experienceTransaction.findMany({
        where: { characterId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: { session: { select: { number: true } } },
        take: 200,
      }),
      this.game.db.experienceTransaction.groupBy({
        by: ['kind'],
        where: { characterId },
        _sum: { amount: true },
      }),
    ]);

    const earned = totals.find((item) => item.kind === 'AWARD')?._sum.amount ?? 0;
    const spent = totals.find((item) => item.kind === 'SPEND')?._sum.amount ?? 0;

    return { characterId: character.id, available: earned - spent, earned, spent, items };
  }

  async spend(characterId: string, user: Viewer, raw: unknown) {
    const { c: character, m: membership } = await this.game.character(characterId, user, true);
    const body = Schemas.experienceSpend.parse(raw);
    const campaign = await this.game.db.campaign.findUniqueOrThrow({
      where: { id: character.campaignId },
    });
    const advancement = object(object(campaign.config).advancement);

    if (!advancement.enabled) {
      fail(403, 'FORBIDDEN', 'A evolução por XP está desativada nesta mesa.');
    }

    const category = advancement.categories?.find((item: any) => item.id === body.category);
    if (!category || !category.fields.includes(body.trait)) {
      fail(400, 'VALIDATION_ERROR', 'Característica não configurada para evolução.');
    }

    return this.game.command(
      user,
      body.commandId,
      `xp-spend:${characterId}`,
      body,
      async (transaction) => {
        await transaction.$executeRaw`SELECT id FROM "Character" WHERE id=${characterId}::uuid FOR UPDATE`;

        const liveCharacter = await transaction.character.findUniqueOrThrow({
          where: { id: characterId },
        });
        const data = object(liveCharacter.data);
        const values = object(data[category.collection]);
        const currentRating = Number(values[body.trait] ?? 0);
        if (currentRating >= category.maximum) {
          fail(422, 'RULES_VIOLATION', 'Esta característica já atingiu o limite configurado.');
        }

        const cost = currentRating === 0 ? category.newCost : currentRating * category.multiplier;
        if (!Number.isInteger(cost) || cost <= 0) {
          fail(422, 'RULES_VIOLATION', 'Custo de XP inválido nesta categoria.');
        }

        const history = await transaction.experienceTransaction.findMany({
          where: { characterId },
          select: { kind: true, amount: true },
        });
        const balance = history.reduce(
          (total, item) => total + (item.kind === 'AWARD' ? item.amount : -item.amount),
          0,
        );
        if (balance < cost) {
          fail(422, 'RULES_VIOLATION', 'XP disponível insuficiente.');
        }

        const updatedCharacter = await transaction.character.update({
          where: { id: characterId, revision: liveCharacter.revision },
          data: {
            data: json({
              ...data,
              [category.collection]: { ...values, [body.trait]: currentRating + 1 },
            }),
            revision: { increment: 1 },
          },
          include: { grants: true },
        });
        const sessionId = await activeSessionId(transaction, character.campaignId);
        const movement = await transaction.experienceTransaction.create({
          data: {
            campaignId: character.campaignId,
            characterId,
            sessionId,
            actorId: user.id,
            kind: 'SPEND',
            amount: cost,
            category: category.id,
            trait: body.trait,
            note: `${body.trait} · ${currentRating} → ${currentRating + 1}`,
          },
        });

        return {
          character: this.game.projectCharacter(updatedCharacter, user, membership.role),
          transaction: movement,
          available: balance - cost,
        };
      },
    );
  }
}

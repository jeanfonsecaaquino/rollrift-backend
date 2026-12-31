import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { GameService } from './game.service';
import * as Schemas from './schemas';
import type { Viewer } from '../domain/permissions';
import { fail } from '../common/errors';

@Injectable()
export class SessionService {
  constructor(private readonly game: GameService) {}

  async list(campaignId: string, user: Viewer) {
    await this.game.member(campaignId, user, true);

    const sessions = await this.game.db.playSession.findMany({
      where: { campaignId },
      orderBy: { number: 'desc' },
      take: 30,
      include: {
        _count: { select: { rolls: true, messages: true } },
        experience: {
          where: { kind: 'AWARD' },
          select: { amount: true },
        },
      },
    });

    return {
      items: sessions.map((session) => ({
        id: session.id,
        number: session.number,
        startedAt: session.startedAt,
        endedAt: session.endedAt,
        rolls: session._count.rolls,
        messages: session._count.messages,
        xpAwarded: session.experience.reduce((sum, award) => sum + award.amount, 0),
      })),
    };
  }

  async start(campaignId: string, user: Viewer, raw: unknown) {
    await this.game.member(campaignId, user, true);
    const body = Schemas.sessionStart.parse(raw);

    return this.game.command(
      user,
      body.commandId,
      `session-start:${campaignId}`,
      {},
      async (transaction) => {
        await this.lockCampaign(transaction, campaignId);

        const active = await transaction.playSession.findFirst({
          where: { campaignId, endedAt: null },
          select: { id: true },
        });
        if (active) {
          fail(409, 'RULES_VIOLATION', 'Já existe uma sessão aberta.');
        }

        const latest = await transaction.playSession.aggregate({
          where: { campaignId },
          _max: { number: true },
        });
        const session = await transaction.playSession.create({
          data: { campaignId, number: (latest._max.number ?? 0) + 1 },
        });

        await transaction.campaign.update({
          where: { id: campaignId },
          data: { revision: { increment: 1 } },
        });

        return session;
      },
    );
  }

  async finish(campaignId: string, sessionId: string, user: Viewer, raw: unknown) {
    await this.game.member(campaignId, user, true);
    const body = Schemas.sessionEnd.parse(raw);

    return this.game.command(
      user,
      body.commandId,
      `session-end:${sessionId}`,
      body,
      async (transaction) => {
        await this.lockCampaign(transaction, campaignId);

        const session = await transaction.playSession.findFirst({
          where: { id: sessionId, campaignId },
        });
        if (!session) {
          fail(404, 'NOT_FOUND', 'Sessão não encontrada.');
        }
        if (session.endedAt) {
          fail(409, 'RULES_VIOLATION', 'Esta sessão já foi encerrada.');
        }

        await this.validateAwardTargets(transaction, campaignId, body.awards);
        const awards = await Promise.all(
          body.awards
            .filter((award) => award.amount > 0)
            .map((award) =>
              transaction.experienceTransaction.create({
                data: {
                  campaignId,
                  characterId: award.characterId,
                  sessionId,
                  actorId: user.id,
                  kind: 'AWARD',
                  amount: award.amount,
                  note: `XP da sessão ${session.number}`,
                },
              }),
            ),
        );

        const endedSession = await transaction.playSession.update({
          where: { id: sessionId },
          data: { endedAt: new Date() },
        });
        await transaction.campaign.update({
          where: { id: campaignId },
          data: { revision: { increment: 1 } },
        });

        return { session: endedSession, awarded: awards };
      },
    );
  }

  private async lockCampaign(transaction: Prisma.TransactionClient, campaignId: string) {
    await transaction.$executeRaw`SELECT id FROM "Campaign" WHERE id=${campaignId}::uuid FOR UPDATE`;
  }

  private async validateAwardTargets(
    transaction: Prisma.TransactionClient,
    campaignId: string,
    awards: Array<{ characterId: string; amount: number }>,
  ) {
    const ids = awards.map((award) => award.characterId);
    const characters = await transaction.character.findMany({
      where: { campaignId, id: { in: ids } },
      select: { id: true },
    });
    if (characters.length !== new Set(ids).size) {
      fail(400, 'VALIDATION_ERROR', 'Há uma ficha que não pertence a esta mesa.');
    }
  }
}

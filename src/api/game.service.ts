import { Injectable } from '@nestjs/common';
import { Prisma, CampaignRole } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../db/prisma.service';
import { fail } from '../common/errors';
import { Viewer, characterAccess, projectRoll, projectMessage } from '../domain/permissions';
import {
  CreationConfig,
  DiceConfig,
  evaluateCreation,
  initialAllocation,
  resolveDice,
  ATTRIBUTE_GROUPS,
  SKILL_GROUPS,
} from '../domain/rules';
import * as S from './schemas';
import { normalizeEntries, evaluateEntryRoll } from '../domain/sheet-entries';
import { activeSessionId } from '../domain/sessions';
export const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
export const object = (v: unknown) => v as Record<string, any>;
function canonical(v: any): string {
  return v && typeof v === 'object'
    ? Array.isArray(v)
      ? '[' + v.map(canonical).join(',') + ']'
      : '{' +
        Object.keys(v)
          .sort()
          .map((k) => JSON.stringify(k) + ':' + canonical(v[k]))
          .join(',') +
        '}'
    : JSON.stringify(v);
}
@Injectable()
export class GameService {
  constructor(readonly db: PrismaService) {}
  async member(campaignId: string, user: Viewer, requireGM = false) {
    const member = await this.db.membership.findUnique({
      where: { campaignId_userId: { campaignId, userId: user.id } },
    });
    if (!member) fail(404, 'NOT_FOUND', 'Mesa não encontrada.');
    if (requireGM && member.role !== 'GM')
      fail(403, 'FORBIDDEN', 'Apenas o mestre pode realizar esta ação.');
    return member;
  }
  async character(id: string, user: Viewer, control = false) {
    const c = await this.db.character.findUnique({ where: { id }, include: { grants: true } });
    if (!c) fail(404, 'NOT_FOUND', 'Ficha não encontrada.');
    const m = await this.member(c.campaignId, user),
      access = characterAccess(c, user.id, m.role);
    if (access === 'NONE') fail(404, 'NOT_FOUND', 'Ficha não encontrada.');
    if (control && access !== 'CONTROL')
      fail(403, 'FORBIDDEN', 'Você tem acesso de leitura, sem controle.');
    return { c, m, access };
  }
  projectCharacter(c: any, user: Viewer, role: string) {
    const access = characterAccess(c, user.id, role);
    if (access === 'NONE') return null;
    const { gmNotes, grants: _grants, ...rest } = c;
    return {
      ...rest,
      data: normalizeEntries(object(c.data)),
      access,
      ...(role === 'GM' ? { gmNotes } : {}),
    };
  }
  async command(
    user: Viewer,
    commandId: string,
    scope: string,
    payload: unknown,
    run: (tx: Prisma.TransactionClient) => Promise<unknown>,
  ) {
    const fingerprint = createHash('sha256').update(canonical(payload)).digest('hex');
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.id + commandId}))`;
        const old = await tx.commandReceipt.findUnique({
          where: { userId_commandId: { userId: user.id, commandId } },
        });
        if (old) {
          if (old.scope !== scope || old.fingerprint !== fingerprint)
            fail(409, 'IDEMPOTENCY_CONFLICT', 'Comando reutilizado com outro conteúdo.');
          return old.result;
        }
        const result = await run(tx);
        await tx.commandReceipt.create({
          data: { userId: user.id, commandId, scope, fingerprint, result: json(result) },
        });
        return result;
      },
      { timeout: 15000 },
    );
  }
  async campaigns(user: Viewer) {
    return {
      items: await this.db.campaign.findMany({
        where: { memberships: { some: { userId: user.id } } },
        include: { systemRelease: true, memberships: { where: { userId: user.id } } },
        orderBy: { createdAt: 'asc' },
      }),
    };
  }
  async createCampaign(user: Viewer, raw: unknown) {
    const data = S.campaignCreate.parse(raw);
    if (!user.realmRoles.includes('gm'))
      fail(403, 'FORBIDDEN', 'Seu perfil não permite criar mesas.');
    const release = await this.db.systemRelease.findUnique({ where: { id: data.systemReleaseId } });
    if (!release) fail(400, 'VALIDATION_ERROR', 'Sistema não disponível.');
    return this.db.campaign.create({
      data: {
        name: data.name,
        ownerId: user.id,
        systemReleaseId: release.id,
        config: json({
          creation: release.creationConfig,
          dice: release.diceConfig,
          advancement: release.advancementConfig,
        }),
        atmosphere: json({ activeTheme: 'classic', presets: {} }),
        memberships: { create: { userId: user.id, role: 'GM' } },
        sessions: { create: { number: 1 } },
      },
    });
  }
  async getCampaign(id: string, user: Viewer) {
    const m = await this.member(id, user),
      campaign = await this.db.campaign.findUniqueOrThrow({
        where: { id },
        include: { systemRelease: true },
      });
    return {
      ...campaign,
      atmosphere: campaign.atmosphere || { activeTheme: 'classic', presets: {} },
      role: m.role,
    };
  }
  async members(id: string, user: Viewer) {
    await this.member(id, user, true);
    const members = await this.db.membership.findMany({
        where: { campaignId: id },
        include: { user: { select: { id: true, name: true, email: true } } },
      }),
      characters = await this.db.character.findMany({
        where: { campaignId: id },
        include: { grants: true },
      });
    return {
      items: members.map((m) => ({
        ...m,
        characters: characters.map((c) => ({
          id: c.id,
          name: c.name,
          access: characterAccess(c, m.userId, m.role),
          source: m.role === 'GM' ? 'GM' : c.ownerId === m.userId ? 'OWNER' : 'GRANT',
        })),
      })),
    };
  }
  async setMember(id: string, target: string, role: CampaignRole, user: Viewer) {
    await this.member(id, user, true);
    if (!(await this.db.user.findUnique({ where: { id: target } })))
      fail(404, 'NOT_FOUND', 'Usuário ainda não entrou na plataforma.');
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Campaign" WHERE id=${id}::uuid FOR UPDATE`;
      const old = await tx.membership.findUnique({
        where: { campaignId_userId: { campaignId: id, userId: target } },
      });
      if (
        old?.role === 'GM' &&
        role === 'PLAYER' &&
        (await tx.membership.count({ where: { campaignId: id, role: 'GM' } })) <= 1
      )
        fail(409, 'RULES_VIOLATION', 'A mesa deve manter ao menos um mestre.');
      return tx.membership.upsert({
        where: { campaignId_userId: { campaignId: id, userId: target } },
        create: { campaignId: id, userId: target, role },
        update: { role },
      });
    });
  }
  async config(id: string, user: Viewer) {
    await this.member(id, user);
    const c = await this.db.campaign.findUniqueOrThrow({ where: { id } });
    return { ...object(c.config), revision: c.revision };
  }
  async updateConfig(id: string, user: Viewer, raw: unknown) {
    await this.member(id, user, true);
    const body = S.configUpdate.parse(raw),
      old = await this.db.campaign.findUniqueOrThrow({ where: { id } }),
      oldConfig = object(old.config),
      advancement = body.advancement || oldConfig.advancement;
    if (!advancement)
      fail(409, 'RULES_VIOLATION', 'Configuração de evolução ausente para esta edição.');
    return this.db.campaign.update({
      where: { id, revision: body.revision },
      data: {
        config: json({
          creation: { ...body.creation, version: oldConfig.creation.version + 1 },
          dice: { ...body.dice, version: oldConfig.dice.version + 1 },
          advancement: { ...advancement, version: (oldConfig.advancement?.version || 0) + 1 },
        }),
        revision: { increment: 1 },
      },
    });
  }
  async listCharacters(id: string, user: Viewer) {
    const m = await this.member(id, user);
    const all = await this.db.character.findMany({
      where: { campaignId: id },
      include: { grants: true },
      orderBy: { createdAt: 'asc' },
    });
    return { items: all.map((c) => this.projectCharacter(c, user, m.role)).filter(Boolean) };
  }
  validateTraits(data: any, config: CreationConfig) {
    const allowed = new Set([
      ...ATTRIBUTE_GROUPS.flatMap((g) => [...g[1]]),
      ...SKILL_GROUPS.flatMap((g) => [...g[1]]),
    ]);
    for (const key of Object.keys(data.traits))
      if (!allowed.has(key as any))
        fail(400, 'VALIDATION_ERROR', 'Característica desconhecida: ' + key);
    for (const [kind, values, names] of [
      ['backgrounds', data.backgrounds, config.backgrounds],
      ['disciplines', data.disciplines, config.disciplines],
      ['virtues', data.virtues, ['Consciência', 'Autocontrole', 'Coragem']],
      ['resources', data.resources, ['Humanidade', 'Força de vontade']],
    ] as any) {
      if (
        Object.keys(values).some(
          (n) =>
            !names.includes(n) &&
            !data.entries?.some((entry: any) => entry.category === kind && entry.name === n),
        )
      )
        fail(400, 'VALIDATION_ERROR', 'Campo desconhecido em ' + kind);
    }
  }
  async createCharacter(id: string, user: Viewer, raw: unknown) {
    await this.member(id, user);
    const body = S.characterCreate.parse(raw),
      campaign = await this.db.campaign.findUniqueOrThrow({ where: { id } }),
      rules = object(campaign.config).creation as CreationConfig;
    const data = body.data || {
      ...evaluateCreation(initialAllocation(rules), rules, 'FREE').data,
      bio: '',
    };
    this.validateTraits(data, rules);
    return this.db.character.create({
      data: {
        campaignId: id,
        ownerId: user.id,
        name: body.name,
        data: json(data),
        creation: json({ mode: 'FREE', rulesSnapshot: rules }),
      },
    });
  }
  async getCharacter(id: string, user: Viewer) {
    const { c, m } = await this.character(id, user);
    return this.projectCharacter(c, user, m.role);
  }
  async patchCharacter(id: string, user: Viewer, raw: unknown) {
    const { c, m } = await this.character(id, user, true),
      body = S.characterPatch.parse(raw);
    if (body.gmNotes !== undefined && m.role !== 'GM')
      fail(403, 'FORBIDDEN', 'Notas privadas são exclusivas do mestre.');
    if (body.data) {
      const campaign = await this.db.campaign.findUniqueOrThrow({ where: { id: c.campaignId } });
      this.validateTraits(body.data, object(campaign.config).creation);
    }
    if (body.portraitAssetId) await this.assetForCampaign(body.portraitAssetId, c.campaignId, user);
    const updated = await this.db.character.update({
      where: { id, revision: body.revision },
      data: {
        ...(body.name ? { name: body.name } : {}),
        ...(body.data ? { data: json(body.data) } : {}),
        ...(body.gmNotes !== undefined ? { gmNotes: body.gmNotes } : {}),
        ...(body.portraitAssetId !== undefined ? { portraitAssetId: body.portraitAssetId } : {}),
        revision: { increment: 1 },
      },
      include: { grants: true },
    });
    return this.projectCharacter(updated, user, m.role);
  }
  async grant(id: string, target: string, access: 'NONE' | 'READ' | 'CONTROL', user: Viewer) {
    const c = await this.db.character.findUnique({ where: { id } });
    if (!c) fail(404, 'NOT_FOUND', 'Ficha não encontrada.');
    await this.member(c.campaignId, user, true);
    await this.member(c.campaignId, { id: target, realmRoles: [] });
    return this.db.$transaction(async (tx) => {
      if (access === 'NONE')
        await tx.characterGrant.deleteMany({ where: { characterId: id, userId: target } });
      else
        await tx.characterGrant.upsert({
          where: { characterId_userId: { characterId: id, userId: target } },
          create: { characterId: id, userId: target, access },
          update: { access },
        });
      await tx.auditEvent.create({
        data: {
          campaignId: c.campaignId,
          actorId: user.id,
          action: 'CHARACTER_GRANT',
          resourceId: id,
          details: json({ target, access }),
        },
      });
      return { characterId: id, userId: target, access };
    });
  }
  async createDraft(id: string, user: Viewer, raw: unknown) {
    await this.member(id, user);
    const body = S.draftCreate.parse(raw),
      campaign = await this.db.campaign.findUniqueOrThrow({ where: { id } }),
      rules = object(campaign.config).creation as CreationConfig;
    return this.db.draft.create({
      data: {
        campaignId: id,
        authorId: user.id,
        name: body.name,
        mode: body.mode,
        rulesSnapshot: json(rules),
        data: json(initialAllocation(rules)),
      },
    });
  }
  async draft(id: string, user: Viewer) {
    const draft = await this.db.draft.findUnique({ where: { id } });
    if (!draft) fail(404, 'NOT_FOUND', 'Rascunho não encontrado.');
    const m = await this.member(draft.campaignId, user);
    if (draft.authorId !== user.id && m.role !== 'GM')
      fail(404, 'NOT_FOUND', 'Rascunho não encontrado.');
    return draft;
  }
  async patchDraft(id: string, user: Viewer, raw: unknown) {
    const d = await this.draft(id, user),
      body = S.draftPatch.parse(raw);
    if (d.completedCharacterId) fail(409, 'REVISION_CONFLICT', 'Rascunho já concluído.');
    return this.db.draft.update({
      where: { id, revision: body.revision },
      data: {
        data: json(body.data),
        ...(body.name ? { name: body.name } : {}),
        revision: { increment: 1 },
      },
    });
  }
  async validateDraft(id: string, user: Viewer) {
    const d = await this.draft(id, user);
    return evaluateCreation(d.data, d.rulesSnapshot as unknown as CreationConfig, d.mode);
  }
  async completeDraft(id: string, user: Viewer, raw: unknown) {
    const d = await this.draft(id, user),
      body = S.complete.parse(raw);
    const result = await this.command(user, body.commandId, 'draft:' + id, body, async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Draft" WHERE id=${id}::uuid FOR UPDATE`;
      const current = await tx.draft.findUniqueOrThrow({ where: { id } });
      if (current.completedCharacterId || current.revision !== body.revision)
        fail(409, 'REVISION_CONFLICT', 'Rascunho já concluído ou alterado.');
      const evaluated = evaluateCreation(
        current.data,
        current.rulesSnapshot as unknown as CreationConfig,
        current.mode,
      );
      if (!evaluated.valid)
        fail(422, 'RULES_VIOLATION', 'Distribuição de pontos inválida.', evaluated);
      const character = await tx.character.create({
        data: {
          campaignId: d.campaignId,
          ownerId: d.authorId,
          name: current.name,
          data: json({ ...evaluated.data, bio: '' }),
          creation: json({
            mode: current.mode,
            rulesSnapshot: current.rulesSnapshot,
            ledger: evaluated.ledger,
            allocation: current.data,
          }),
        },
      });
      await tx.draft.update({
        where: { id },
        data: { completedCharacterId: character.id, revision: { increment: 1 } },
      });
      return character;
    });
    return result;
  }
  async macros(id: string, user: Viewer) {
    await this.member(id, user);
    const all = await this.db.macro.findMany({
        where: { campaignId: id },
        include: { character: { include: { grants: true } } },
      }),
      m = await this.member(id, user);
    return {
      items: all
        .filter((x) => characterAccess(x.character, user.id, m.role) === 'CONTROL')
        .map(({ character: _character, ...rest }) => rest),
    };
  }
  async createMacro(id: string, user: Viewer, raw: unknown) {
    await this.member(id, user);
    const b = S.macroCreate.parse(raw),
      { c } = await this.character(b.characterId, user, true);
    if (c.campaignId !== id) fail(400, 'VALIDATION_ERROR', 'Personagem de outra campanha.');
    this.assertMacro(b.definition, object(c.data));
    return this.db.macro.create({
      data: {
        campaignId: id,
        characterId: c.id,
        authorId: user.id,
        name: b.name,
        definition: json(b.definition),
      },
    });
  }
  assertMacro(def: any, data: any) {
    for (const field of [def.a, def.b])
      if (!Object.hasOwn(data.traits, field))
        fail(400, 'VALIDATION_ERROR', 'A macro referencia característica ausente: ' + field);
  }
  async patchMacro(id: string, user: Viewer, raw: unknown) {
    const macro = await this.db.macro.findUnique({ where: { id } });
    if (!macro) fail(404, 'NOT_FOUND', 'Macro não encontrada.');
    const { c, m } = await this.character(macro.characterId, user, true);
    if (macro.authorId !== user.id && m.role !== 'GM')
      fail(403, 'FORBIDDEN', 'Você não pode editar esta macro.');
    const b = S.macroPatch.parse(raw);
    if (b.definition) this.assertMacro(b.definition, object(c.data));
    return this.db.macro.update({
      where: { id, revision: b.revision },
      data: {
        ...(b.name ? { name: b.name } : {}),
        ...(b.definition ? { definition: json(b.definition) } : {}),
        revision: { increment: 1 },
      },
    });
  }
  async deleteMacro(id: string, user: Viewer) {
    const macro = await this.db.macro.findUnique({ where: { id } });
    if (!macro) fail(404, 'NOT_FOUND', 'Macro não encontrada.');
    const { m } = await this.character(macro.characterId, user, true);
    if (macro.authorId !== user.id && m.role !== 'GM')
      fail(403, 'FORBIDDEN', 'Macro de outro autor.');
    await this.db.macro.delete({ where: { id } });
    return { deleted: true };
  }
  async roll(id: string, user: Viewer, raw: unknown, macroId?: string) {
    const b = macroId ? S.rollMacro.parse(raw) : S.rollFree.parse(raw);
    const macro = macroId ? await this.db.macro.findUnique({ where: { id: macroId } }) : null;
    if (macroId && !macro) fail(404, 'NOT_FOUND', 'Macro não encontrada.');
    const characterId = macro?.characterId || (b as any).characterId,
      { c, m } = await this.character(characterId, user, true);
    if (c.campaignId !== id) fail(400, 'VALIDATION_ERROR', 'Personagem de outra mesa.');
    const campaign = await this.db.campaign.findUniqueOrThrow({ where: { id } }),
      rules = object(campaign.config).dice as DiceConfig,
      def = macro ? object(macro.definition) : null;
    if (def) this.assertMacro(def, object(c.data));
    if (!macro && (b as any).sides !== rules.sides)
      fail(422, 'RULES_VIOLATION', 'Dado incompatível com o perfil atual.');
    const result = await this.command(
      user,
      b.commandId,
      'roll:' + id + ':' + (macroId || 'free'),
      b,
      async (tx) => {
        const live = await tx.character.findUniqueOrThrow({ where: { id: characterId } }),
          data = object(live.data),
          extra = macro ? (b as any).bonus : 0;
        if (def) this.assertMacro(def, data);
        const count = def
            ? Math.max(1, Math.min(30, data.traits[def.a] + data.traits[def.b] + def.bonus + extra))
            : (b as any).count,
          rolled = resolveDice(count, rules),
          aud = (b as any).audience || def?.audience || 'PUBLIC',
          sessionId = await activeSessionId(tx, id);
        return tx.roll.create({
          data: {
            campaignId: id,
            characterId,
            authorId: user.id,
            commandId: b.commandId,
            name: macro?.name || 'Rolagem livre',
            audience: aud,
            sessionId,
            result: json({
              ...rolled,
              target: def?.difficulty || 1,
              characterRevision: live.revision,
              composition: def
                ? {
                    a: def.a,
                    b: def.b,
                    av: data.traits[def.a],
                    bv: data.traits[def.b],
                    bonus: def.bonus + extra,
                  }
                : { count, sides: rules.sides },
            }),
          },
        });
      },
    );
    return projectRoll(result as any, user.id, m.role);
  }
  async saveEntry(id: string, user: Viewer, raw: unknown, entryId?: string) {
    const { c, m } = await this.character(id, user, true),
      body = S.entrySave.parse(raw),
      data = normalizeEntries(object(c.data));
    const index = data.entries.findIndex((e) => e.id === (entryId || body.entry.id));
    if (entryId && index < 0) fail(404, 'NOT_FOUND', 'Item não encontrado.');
    if (!entryId && index >= 0) fail(409, 'CONFLICT', 'Este item já existe.');
    if (entryId && body.entry.id !== entryId)
      fail(400, 'VALIDATION_ERROR', 'Identificador de item inválido.');
    const entries = [...data.entries];
    if (index < 0) entries.push(body.entry);
    else entries[index] = body.entry;
    const next = S.characterData.parse({ ...data, entries });
    const updated = await this.db.character.update({
      where: { id, revision: body.revision },
      data: { data: json(next), revision: { increment: 1 } },
      include: { grants: true },
    });
    return this.projectCharacter(updated, user, m.role);
  }
  async deleteEntry(id: string, entryId: string, user: Viewer, raw: unknown) {
    const { c, m } = await this.character(id, user, true),
      body = S.entryDelete.parse(raw),
      data = normalizeEntries(object(c.data));
    if (!data.entries.some((e) => e.id === entryId)) fail(404, 'NOT_FOUND', 'Item não encontrado.');
    const next = S.characterData.parse({
      ...data,
      entries: data.entries.filter((e) => e.id !== entryId),
    });
    const updated = await this.db.character.update({
      where: { id, revision: body.revision },
      data: { data: json(next), revision: { increment: 1 } },
      include: { grants: true },
    });
    return this.projectCharacter(updated, user, m.role);
  }
  async rollEntry(id: string, entryId: string, user: Viewer, raw: unknown) {
    const { c, m } = await this.character(id, user, true),
      body = S.entryRollRequest.parse(raw);
    const result = await this.command(
      user,
      body.commandId,
      'entry:' + id + ':' + entryId,
      body,
      async (tx) => {
        const live = await tx.character.findUniqueOrThrow({ where: { id } }),
          data = normalizeEntries(object(live.data));
        const entry = data.entries.find((e) => e.id === entryId);
        if (!entry) fail(404, 'NOT_FOUND', 'Item não encontrado.');
        let formula;
        try {
          formula = evaluateEntryRoll(entry, data, body.bonus);
        } catch (error) {
          fail(422, 'RULES_VIOLATION', (error as Error).message);
        }
        const campaign = await tx.campaign.findUniqueOrThrow({ where: { id: c.campaignId } }),
          rules = object(campaign.config).dice as DiceConfig;
        const rolled = resolveDice(formula.count, rules),
          total = rolled.faces.reduce((sum, n) => sum + n, 0) + formula.modifier,
          sessionId = await activeSessionId(tx, c.campaignId);
        return tx.roll.create({
          data: {
            campaignId: c.campaignId,
            characterId: id,
            authorId: user.id,
            commandId: body.commandId,
            name: entry.name,
            audience: body.audience || entry.roll!.audience,
            sessionId,
            result: json({
              ...rolled,
              target: formula.target,
              ...(formula.mode === 'sum' ? { total } : {}),
              characterRevision: live.revision,
              entrySnapshot: entry,
              composition: {
                mode: formula.mode,
                terms: formula.terms,
                bonus: formula.bonus,
                count: formula.count,
                sides: rules.sides,
                modifier: formula.modifier,
              },
            }),
          },
        });
      },
    );
    return projectRoll(result as any, user.id, m.role);
  }
  async messages(id: string, user: Viewer, limit = 100, cursor?: string) {
    const m = await this.member(id, user),
      items = await this.db.chatMessage.findMany({
        where: { campaignId: id },
        include: { author: { select: { name: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
    return { items: items.map((x) => projectMessage(x, user.id, m.role)).filter(Boolean) };
  }
  async addMessage(id: string, user: Viewer, raw: unknown) {
    await this.member(id, user);
    const b = S.messageCreate.parse(raw);
    return this.command(user, b.commandId, 'message:' + id, b, async (tx) =>
      tx.chatMessage.create({
        data: { campaignId: id, authorId: user.id, sessionId: await activeSessionId(tx, id), ...b },
      }),
    );
  }
  async rolls(id: string, user: Viewer, limit = 100, cursor?: string) {
    const m = await this.member(id, user),
      items = await this.db.roll.findMany({
        where: { campaignId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
    return { items: items.map((x) => projectRoll(x, user.id, m.role)).filter(Boolean) };
  }
  async scenes(id: string, user: Viewer) {
    await this.member(id, user);
    return {
      items: await this.db.scene.findMany({
        where: { campaignId: id },
        include: {
          tokens: {
            include: {
              character: { select: { name: true, portraitAssetId: true, ownerId: true } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
    };
  }
  async scene(id: string, user: Viewer, gm = false) {
    const s = await this.db.scene.findUnique({ where: { id } });
    if (!s) fail(404, 'NOT_FOUND', 'Cena não encontrada.');
    await this.member(s.campaignId, user, gm);
    return s;
  }
  async createScene(id: string, user: Viewer, raw: unknown) {
    await this.member(id, user, true);
    const b = S.sceneCreate.parse(raw);
    return this.db.scene.create({
      data: {
        campaignId: id,
        name: b.name,
        settings: json(
          b.settings || {
            unitSize: 1,
            unitName: 'unidade',
            snap: true,
            backgroundAssetId: null,
            backgroundMode: 'cover',
          },
        ),
        objects: [],
      },
    });
  }
  async updateScene(id: string, user: Viewer, raw: unknown) {
    const s = await this.scene(id, user, true),
      b = S.scenePatch.parse(raw);
    for (const assetId of [
      b.settings?.backgroundAssetId,
      ...(b.objects || []).map((o) => o.assetId),
    ].filter(Boolean) as string[])
      await this.assetForCampaign(assetId, s.campaignId, user);
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Campaign" WHERE id=${s.campaignId}::uuid FOR UPDATE`;
      if (b.active)
        await tx.scene.updateMany({
          where: { campaignId: s.campaignId, id: { not: id } },
          data: { active: false, revision: { increment: 1 } },
        });
      const changed = await tx.scene.update({
        where: { id, revision: b.revision },
        data: {
          ...(b.name ? { name: b.name } : {}),
          ...(b.active !== undefined ? { active: b.active } : {}),
          ...(b.settings ? { settings: json(b.settings) } : {}),
          ...(b.objects ? { objects: json(b.objects) } : {}),
          revision: { increment: 1 },
        },
      });
      return changed;
    });
  }
  async createToken(id: string, user: Viewer, raw: unknown) {
    const scene = await this.scene(id, user, true),
      b = S.tokenCreate.parse(raw),
      { c } = await this.character(b.characterId, user);
    if (c.campaignId !== scene.campaignId)
      fail(400, 'VALIDATION_ERROR', 'Ficha de outra campanha.');
    const snap = object(scene.settings).snap;
    return this.db.token.create({
      data: {
        sceneId: id,
        characterId: c.id,
        col: snap ? Math.round(b.col) : b.col,
        row: snap ? Math.round(b.row) : b.row,
      },
    });
  }
  async moveToken(id: string, user: Viewer, raw: unknown) {
    const t = await this.db.token.findUnique({ where: { id }, include: { scene: true } });
    if (!t) fail(404, 'NOT_FOUND', 'Token não encontrado.');
    await this.character(t.characterId, user, true);
    await this.member(t.scene.campaignId, user);
    const b = S.tokenPatch.parse(raw),
      snap = object(t.scene.settings).snap;
    return this.db.token.update({
      where: { id, revision: b.revision },
      data: {
        col: snap ? Math.round(b.col) : b.col,
        row: snap ? Math.round(b.row) : b.row,
        revision: { increment: 1 },
      },
    });
  }
  async deleteToken(id: string, user: Viewer) {
    const t = await this.db.token.findUnique({ where: { id }, include: { scene: true } });
    if (!t) fail(404, 'NOT_FOUND', 'Token não encontrado.');
    await this.member(t.scene.campaignId, user, true);
    await this.db.token.delete({ where: { id } });
    return { deleted: true };
  }
  async handouts(id: string, user: Viewer) {
    const m = await this.member(id, user);
    return {
      items: await this.db.handout.findMany({
        where: { campaignId: id, ...(m.role === 'GM' ? {} : { shared: true }) },
        orderBy: { createdAt: 'asc' },
      }),
    };
  }
  async createHandout(id: string, user: Viewer, raw: unknown) {
    await this.member(id, user, true);
    const b = S.handoutCreate.parse(raw);
    if (b.assetId) await this.assetForCampaign(b.assetId, id, user);
    return this.db.$transaction(async (tx) => {
      return tx.handout.create({ data: { campaignId: id, ...b } });
    });
  }
  async patchHandout(id: string, user: Viewer, raw: unknown) {
    const h = await this.db.handout.findUnique({ where: { id } });
    if (!h) fail(404, 'NOT_FOUND', 'Conteúdo não encontrado.');
    await this.member(h.campaignId, user, true);
    const b = S.handoutPatch.parse(raw);
    if (b.assetId) await this.assetForCampaign(b.assetId, h.campaignId, user);
    const { revision, ...data } = b;
    return this.db.$transaction(async (tx) => {
      const updated = await tx.handout.update({
        where: { id, revision },
        data: { ...data, revision: { increment: 1 } },
      });
      return updated;
    });
  }
  async assetForCampaign(id: string, campaignId: string, user: Viewer) {
    const asset = await this.db.asset.findUnique({ where: { id } }),
      m = await this.member(campaignId, user);
    if (!asset || asset.campaignId !== campaignId) fail(404, 'NOT_FOUND', 'Imagem não encontrada.');
    if (m.role !== 'GM' && asset.ownerId !== user.id && !asset.shared)
      fail(403, 'FORBIDDEN', 'Imagem privada.');
    return asset;
  }
  async exportCharacter(id: string, user: Viewer) {
    const { c } = await this.character(id, user),
      campaign = await this.db.campaign.findUniqueOrThrow({
        where: { id: c.campaignId },
        include: { systemRelease: true },
      });
    return {
      format: 'rollrift.character',
      version: 1,
      systemId: campaign.systemRelease.systemId,
      edition: campaign.systemRelease.edition,
      releaseVersion: campaign.systemRelease.version,
      character: { name: c.name, data: c.data },
    };
  }
  async previewImport(id: string, user: Viewer, raw: unknown) {
    await this.member(id, user);
    const b = S.importRequest.parse(raw);
    if (Buffer.byteLength(JSON.stringify(b.payload)) > 262144)
      fail(413, 'PAYLOAD_TOO_LARGE', 'Arquivo de ficha acima de 256 KiB.');
    const campaign = await this.db.campaign.findUniqueOrThrow({
      where: { id },
      include: { systemRelease: true },
    });
    let envelope: any;
    const warnings: string[] = [];
    if (b.format === 'rollrift-v1') envelope = S.exportEnvelope.parse(b.payload);
    else {
      const p = object(b.payload);
      if (!p || typeof p.name !== 'string' || !p.data)
        fail(400, 'VALIDATION_ERROR', 'Use {name,data} com uma única ficha do protótipo.');
      envelope = {
        format: 'rollrift.character',
        version: 1,
        systemId: campaign.systemRelease.systemId,
        edition: 'V20',
        releaseVersion: campaign.systemRelease.version,
        character: { name: S.name.parse(p.name), data: S.characterData.parse(p.data) },
      };
      warnings.push('Importação de dados do protótipo; revisão manual recomendada.');
    }
    if (
      envelope.systemId !== campaign.systemRelease.systemId ||
      envelope.edition !== campaign.systemRelease.edition ||
      envelope.releaseVersion !== campaign.systemRelease.version
    )
      fail(422, 'RULES_VIOLATION', 'Sistema, edição ou release incompatível.');
    this.validateTraits(envelope.character.data, object(campaign.config).creation);
    return this.db.importPreview.create({
      data: {
        campaignId: id,
        authorId: user.id,
        data: json(envelope.character),
        warnings: json(warnings),
      },
    });
  }
  async commitImport(id: string, user: Viewer, raw: unknown) {
    const p = await this.db.importPreview.findUnique({ where: { id } });
    if (!p) fail(404, 'NOT_FOUND', 'Prévia não encontrada.');
    const m = await this.member(p.campaignId, user);
    if (p.authorId !== user.id && m.role !== 'GM') fail(404, 'NOT_FOUND', 'Prévia não encontrada.');
    const { commandId } = S.complete.pick({ commandId: true }).parse(raw);
    return this.command(user, commandId, 'import:' + id, {}, async (tx) => {
      await tx.$executeRaw`SELECT id FROM "ImportPreview" WHERE id=${id}::uuid FOR UPDATE`;
      const live = await tx.importPreview.findUniqueOrThrow({ where: { id } });
      if (live.committedCharacterId)
        return tx.character.findUniqueOrThrow({ where: { id: live.committedCharacterId } });
      const data = object(live.data),
        character = await tx.character.create({
          data: {
            campaignId: p.campaignId,
            ownerId: p.authorId,
            name: data.name,
            data: json(data.data),
            creation: json({ mode: 'IMPORT', sourcePreviewId: id }),
          },
        });
      await tx.importPreview.update({
        where: { id },
        data: { committedCharacterId: character.id },
      });
      return character;
    });
  }
  async catalog(id: string, user: Viewer) {
    const c = await this.getCampaign(id, user);
    return { items: c.systemRelease.catalog };
  }
  async addOption(id: string, user: Viewer, raw: unknown) {
    const { c } = await this.character(id, user, true),
      b = (await import('zod')).z
        .object({ entryId: (await import('zod')).z.string().max(80), revision: S.revision })
        .strict()
        .parse(raw),
      campaign = await this.db.campaign.findUniqueOrThrow({
        where: { id: c.campaignId },
        include: { systemRelease: true },
      }),
      entry = (campaign.systemRelease.catalog as any[]).find((x) => x.id === b.entryId);
    if (!entry) fail(404, 'NOT_FOUND', 'Opção não encontrada.');
    const data = object(c.data);
    if (data.options?.includes(entry.id)) fail(409, 'RULES_VIOLATION', 'Opção já adicionada.');
    if (
      entry.requires &&
      Object.entries(entry.requires).some(([field, n]) => (data.traits[field] || 0) < Number(n))
    )
      fail(422, 'RULES_VIOLATION', 'Pré-requisito não atendido.');
    return this.db.character.update({
      where: { id, revision: b.revision },
      data: {
        data: json({ ...data, options: [...(data.options || []), entry.id] }),
        revision: { increment: 1 },
      },
    });
  }
  async snapshot(id: string, user: Viewer) {
    const campaign = await this.getCampaign(id, user);
    const [characters, macros, scenes, messages, rolls, handouts] = await Promise.all([
      this.listCharacters(id, user),
      this.macros(id, user),
      this.scenes(id, user),
      this.messages(id, user),
      this.rolls(id, user),
      this.handouts(id, user),
    ]);
    return {
      campaign,
      characters: characters.items,
      macros: macros.items,
      scenes: scenes.items,
      messages: messages.items,
      rolls: rolls.items,
      handouts: handouts.items,
    };
  }
}

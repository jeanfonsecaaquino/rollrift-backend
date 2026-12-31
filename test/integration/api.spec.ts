import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { generateKeyPair, SignJWT, jwtVerify } from 'jose';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../../src/app.module';
import { TokenVerifier } from '../../src/auth/auth';
import { PrismaService } from '../../src/db/prisma.service';
import { ApiErrorFilter } from '../../src/common/errors';
import { V20_CONFIG, DICE_CONFIG } from '../../src/domain/rules';
describe('HTTP + PostgreSQL integration', () => {
  let app: any,
    db: PrismaService,
    gmToken: string,
    playerToken: string,
    gm: any,
    player: any,
    campaign: any,
    character: any,
    scene: any,
    privateCharacter: any;
  const gmSub = randomUUID(),
    playerSub = randomUUID();
  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('rollrift_test'))
      throw Error('Use banco rollrift_test isolado.');
    const keys = await generateKeyPair('RS256');
    const issue = (sub: string, roles: string[]) =>
      new SignJWT({ email: sub + '@test.local', realm_access: { roles } })
        .setProtectedHeader({ alg: 'RS256' })
        .setSubject(sub)
        .setIssuer('rollrift-integration')
        .setAudience('rollrift-api')
        .setExpirationTime('10m')
        .sign(keys.privateKey);
    gmToken = await issue(gmSub, ['gm']);
    playerToken = await issue(playerSub, ['player']);
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue({
        verify: async (t: string) =>
          (
            await jwtVerify(t, keys.publicKey, {
              issuer: 'rollrift-integration',
              audience: 'rollrift-api',
              algorithms: ['RS256'],
            })
          ).payload,
      })
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ApiErrorFilter());
    await app.init();
    db = module.get(PrismaService);
    gm = (await request(app.getHttpServer()).get('/api/v1/me').auth(gmToken, { type: 'bearer' }))
      .body;
    player = (
      await request(app.getHttpServer()).get('/api/v1/me').auth(playerToken, { type: 'bearer' })
    ).body;
    await db.systemRelease.upsert({
      where: { id: 'v20-integration' },
      create: {
        id: 'v20-integration',
        systemId: 'vampire',
        edition: 'V20',
        version: 'test',
        name: 'Test',
        schema: {},
        creationConfig: V20_CONFIG as any,
        diceConfig: DICE_CONFIG,
        catalog: [],
      },
      update: {},
    });
    campaign = (
      await request(app.getHttpServer())
        .post('/api/v1/campaigns')
        .auth(gmToken, { type: 'bearer' })
        .send({ name: 'Integração', systemReleaseId: 'v20-integration' })
        .expect(201)
    ).body;
    await request(app.getHttpServer())
      .put(`/api/v1/campaigns/${campaign.id}/members/${player.id}`)
      .auth(gmToken, { type: 'bearer' })
      .send({ role: 'PLAYER' })
      .expect(200);
    character = (
      await request(app.getHttpServer())
        .post(`/api/v1/campaigns/${campaign.id}/characters`)
        .auth(playerToken, { type: 'bearer' })
        .send({ name: 'Jogador' })
        .expect(201)
    ).body;
    privateCharacter = (
      await request(app.getHttpServer())
        .post(`/api/v1/campaigns/${campaign.id}/characters`)
        .auth(gmToken, { type: 'bearer' })
        .send({ name: 'Privado' })
        .expect(201)
    ).body;
    scene = (
      await request(app.getHttpServer())
        .post(`/api/v1/campaigns/${campaign.id}/scenes`)
        .auth(gmToken, { type: 'bearer' })
        .send({ name: 'Cena' })
        .expect(201)
    ).body;
  });
  afterAll(async () => {
    if (db && campaign) {
      const id = campaign.id;
      await db.commandReceipt.deleteMany({ where: { userId: { in: [gm.id, player.id] } } });
      await db.roll.deleteMany({ where: { campaignId: id } });
      await db.chatMessage.deleteMany({ where: { campaignId: id } });
      await db.macro.deleteMany({ where: { campaignId: id } });
      await db.token.deleteMany({ where: { scene: { campaignId: id } } });
      await db.campaign.delete({ where: { id } });
      await db.user.deleteMany({ where: { id: { in: [gm.id, player.id] } } });
    }
    if (app) await app.close();
  });
  it('rejects anonymous access', () =>
    request(app.getHttpServer()).get('/api/v1/campaigns').expect(401));
  it('rejects player role escalation and campaign creation', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/campaigns')
      .auth(playerToken, { type: 'bearer' })
      .send({ name: 'Escalação', systemReleaseId: 'v20-integration' })
      .expect(403);
    await request(app.getHttpServer())
      .put(`/api/v1/campaigns/${campaign.id}/members/${player.id}`)
      .auth(playerToken, { type: 'bearer' })
      .send({ role: 'GM' })
      .expect(403);
  });
  it('hides a private sheet and enforces grant/revocation', async () => {
    const url = `/api/v1/characters/${privateCharacter.id}`;
    await request(app.getHttpServer()).get(url).auth(playerToken, { type: 'bearer' }).expect(404);
    await request(app.getHttpServer())
      .put(url + `/grants/${player.id}`)
      .auth(gmToken, { type: 'bearer' })
      .send({ access: 'READ' })
      .expect(200);
    const read = await request(app.getHttpServer())
      .get(url)
      .auth(playerToken, { type: 'bearer' })
      .expect(200);
    expect(read.body).not.toHaveProperty('gmNotes');
    await request(app.getHttpServer())
      .patch(url)
      .auth(playerToken, { type: 'bearer' })
      .send({ revision: read.body.revision, name: 'Inválido' })
      .expect(403);
    await request(app.getHttpServer())
      .put(url + `/grants/${player.id}`)
      .auth(gmToken, { type: 'bearer' })
      .send({ access: 'NONE' });
    await request(app.getHttpServer()).get(url).auth(playerToken, { type: 'bearer' }).expect(404);
  });
  it('detects concurrent sheet edits', async () => {
    const url = `/api/v1/characters/${character.id}`;
    await request(app.getHttpServer())
      .patch(url)
      .auth(playerToken, { type: 'bearer' })
      .send({ revision: 1, name: 'Atualizado' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(url)
      .auth(playerToken, { type: 'bearer' })
      .send({ revision: 1, name: 'Stale' })
      .expect(409);
  });
  it('deduplicates rolls and does not reveal blind results', async () => {
    const commandId = randomUUID(),
      body = { commandId, characterId: character.id, count: 5, sides: 10, audience: 'BLIND' },
      url = `/api/v1/campaigns/${campaign.id}/rolls`;
    const [a, b] = await Promise.all([
      request(app.getHttpServer()).post(url).auth(playerToken, { type: 'bearer' }).send(body),
      request(app.getHttpServer()).post(url).auth(playerToken, { type: 'bearer' }).send(body),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(a.body.id).toBe(b.body.id);
    expect(a.body).not.toHaveProperty('result');
    const list = await request(app.getHttpServer())
      .get(url)
      .auth(gmToken, { type: 'bearer' })
      .expect(200);
    expect(list.body.items[0].result.faces).toHaveLength(5);
    await request(app.getHttpServer())
      .post(url)
      .auth(playerToken, { type: 'bearer' })
      .send({ ...body, count: 6 })
      .expect(409);
  });
  it('allows token movement only for its controller', async () => {
    const token = (
      await request(app.getHttpServer())
        .post(`/api/v1/scenes/${scene.id}/tokens`)
        .auth(gmToken, { type: 'bearer' })
        .send({ characterId: privateCharacter.id, col: 2, row: 3 })
        .expect(201)
    ).body;
    await request(app.getHttpServer())
      .patch(`/api/v1/tokens/${token.id}`)
      .auth(playerToken, { type: 'bearer' })
      .send({ revision: 1, col: 3, row: 3 })
      .expect(404);
  });
  it('does not apply invalid imports', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/campaigns/${campaign.id}/imports/preview`)
      .auth(playerToken, { type: 'bearer' })
      .send({
        format: 'rollrift-v1',
        payload: {
          format: 'rollrift.character',
          version: 1,
          systemId: 'wrong',
          edition: 'V5',
          releaseVersion: 'test',
          character: { name: 'Inválido', data: { traits: {} } },
        },
      })
      .expect(422);
  });
  it('persists descriptive entries, preserves legacy dots and protects read-only access', async () => {
    const url = `/api/v1/characters/${privateCharacter.id}`,
      entry = {
        id: randomUUID(),
        category: 'backgrounds',
        name: 'Rede local',
        rating: 2,
        description: 'Uma rede fictícia de apoio.',
        roll: { terms: [{ source: 'traits', key: 'Destreza' }, { source: 'rating' }] },
      };
    const current = (
      await request(app.getHttpServer()).get(url).auth(gmToken, { type: 'bearer' }).expect(200)
    ).body;
    const saved = (
      await request(app.getHttpServer())
        .post(url + '/entries')
        .auth(gmToken, { type: 'bearer' })
        .send({ revision: current.revision, entry })
        .expect(201)
    ).body;
    expect(saved.data.backgrounds['Rede local']).toBe(2);
    expect(saved.data.entries.find((e: any) => e.id === entry.id).description).toContain(
      'fictícia',
    );
    await request(app.getHttpServer())
      .put(url + `/grants/${player.id}`)
      .auth(gmToken, { type: 'bearer' })
      .send({ access: 'READ' })
      .expect(200);
    await request(app.getHttpServer())
      .put(url + '/entries/' + entry.id)
      .auth(playerToken, { type: 'bearer' })
      .send({ revision: saved.revision, entry: { ...entry, rating: 3 } })
      .expect(403);
    await request(app.getHttpServer())
      .post(url + '/entries/' + entry.id + '/roll')
      .auth(playerToken, { type: 'bearer' })
      .send({ commandId: randomUUID() })
      .expect(403);
    const edited = (
      await request(app.getHttpServer())
        .put(url + '/entries/' + entry.id)
        .auth(gmToken, { type: 'bearer' })
        .send({ revision: saved.revision, entry: { ...entry, rating: 4 } })
        .expect(200)
    ).body;
    expect(edited.data.backgrounds['Rede local']).toBe(4);
    await request(app.getHttpServer())
      .put(url + '/entries/' + entry.id)
      .auth(gmToken, { type: 'bearer' })
      .send({ revision: saved.revision, entry })
      .expect(409);
    await request(app.getHttpServer())
      .delete(url + '/entries/' + entry.id)
      .auth(gmToken, { type: 'bearer' })
      .send({ revision: edited.revision })
      .expect(200);
    await request(app.getHttpServer())
      .put(url + `/grants/${player.id}`)
      .auth(gmToken, { type: 'bearer' })
      .send({ access: 'NONE' })
      .expect(200);
  });
  it('rolls entries authoritatively, deduplicates blind rolls, and snapshots inventory tests', async () => {
    const url = `/api/v1/characters/${character.id}`,
      current = (
        await request(app.getHttpServer())
          .get(url)
          .auth(playerToken, { type: 'bearer' })
          .expect(200)
      ).body;
    const entry = {
      id: randomUUID(),
      category: 'weapons',
      name: 'Arma de treino',
      quantity: 2,
      weight: 1.5,
      equipped: true,
      damage: 'Exemplo',
      roll: {
        mode: 'sum',
        diceCount: 1,
        terms: [
          { source: 'traits', key: 'Destreza' },
          { source: 'fixed', value: 2 },
        ],
        target: 7,
      },
    };
    const saved = (
      await request(app.getHttpServer())
        .post(url + '/entries')
        .auth(playerToken, { type: 'bearer' })
        .send({ revision: current.revision, entry })
        .expect(201)
    ).body;
    expect(saved.data.entries.find((e: any) => e.id === entry.id)).toMatchObject({
      quantity: 2,
      weight: 1.5,
      equipped: true,
    });
    const commandId = randomUUID(),
      payload = { commandId, audience: 'BLIND', bonus: 1 },
      rollUrl = url + '/entries/' + entry.id + '/roll';
    const [a, b] = await Promise.all([
      request(app.getHttpServer())
        .post(rollUrl)
        .auth(playerToken, { type: 'bearer' })
        .send(payload),
      request(app.getHttpServer())
        .post(rollUrl)
        .auth(playerToken, { type: 'bearer' })
        .send(payload),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(a.body.id).toBe(b.body.id);
    expect(a.body).not.toHaveProperty('result');
    const list = (
      await request(app.getHttpServer())
        .get(`/api/v1/campaigns/${campaign.id}/rolls`)
        .auth(gmToken, { type: 'bearer' })
        .expect(200)
    ).body;
    const roll = list.items.find((r: any) => r.id === a.body.id);
    expect(roll.result.faces).toHaveLength(1);
    expect(roll.result.total).toBe(roll.result.faces[0] + current.data.traits.Destreza + 3);
    expect(roll.result.entrySnapshot).toMatchObject({ name: entry.name, quantity: 2 });
    expect(roll.result.characterRevision).toBe(saved.revision);
    await request(app.getHttpServer())
      .post(rollUrl)
      .auth(playerToken, { type: 'bearer' })
      .send({ ...payload, bonus: 2 })
      .expect(409);
    const exported = (
      await request(app.getHttpServer())
        .get(url + '/export')
        .auth(playerToken, { type: 'bearer' })
        .expect(200)
    ).body;
    expect(exported.character.data.entries.find((e: any) => e.id === entry.id).roll.mode).toBe(
      'sum',
    );
    await request(app.getHttpServer())
      .post(`/api/v1/campaigns/${campaign.id}/imports/preview`)
      .auth(playerToken, { type: 'bearer' })
      .send({ format: 'rollrift-v1', payload: exported })
      .expect(201);
  });

  it('edits name, description and story while preserving inventory and enforcing read-only grants', async () => {
    const url = `/api/v1/characters/${character.id}`;
    const current = (
      await request(app.getHttpServer()).get(url).auth(playerToken, { type: 'bearer' }).expect(200)
    ).body;
    const data = {
      ...current.data,
      description: 'Um personagem em uma nova fase.',
      bio: 'Uma história editada pelo proprietário.',
    };
    const edited = (
      await request(app.getHttpServer())
        .patch(url)
        .auth(playerToken, { type: 'bearer' })
        .send({ revision: current.revision, name: 'Nome editado', data })
        .expect(200)
    ).body;
    expect(edited.name).toBe('Nome editado');
    expect(edited.data.description).toBe(data.description);
    expect(edited.data.bio).toBe(data.bio);
    expect(edited.data.entries).toEqual(current.data.entries);
    expect(edited.data.traits).toEqual(current.data.traits);
    const reloaded = (
      await request(app.getHttpServer()).get(url).auth(playerToken, { type: 'bearer' }).expect(200)
    ).body;
    expect(reloaded.data.description).toBe(data.description);
    await request(app.getHttpServer())
      .patch(url)
      .auth(playerToken, { type: 'bearer' })
      .send({ revision: current.revision, name: 'Versão antiga', data })
      .expect(409);
    const privateUrl = `/api/v1/characters/${privateCharacter.id}`;
    await request(app.getHttpServer())
      .put(privateUrl + `/grants/${player.id}`)
      .auth(gmToken, { type: 'bearer' })
      .send({ access: 'READ' })
      .expect(200);
    const readonly = (
      await request(app.getHttpServer())
        .get(privateUrl)
        .auth(playerToken, { type: 'bearer' })
        .expect(200)
    ).body;
    await request(app.getHttpServer())
      .patch(privateUrl)
      .auth(playerToken, { type: 'bearer' })
      .send({
        revision: readonly.revision,
        name: 'Sem permissão',
        data: { ...readonly.data, description: 'Inválida' },
      })
      .expect(403);
    await request(app.getHttpServer())
      .put(privateUrl + `/grants/${player.id}`)
      .auth(gmToken, { type: 'bearer' })
      .send({ access: 'NONE' })
      .expect(200);
  });
});

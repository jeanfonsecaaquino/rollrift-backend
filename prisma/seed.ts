import { PrismaClient } from '@prisma/client';
import {
  V20_CONFIG,
  DICE_CONFIG,
  V20_ADVANCEMENT_CONFIG,
  ATTRIBUTE_GROUPS,
  SKILL_GROUPS,
} from '../src/domain/rules';
const db = new PrismaClient();
export const IDS = {
  gm: '00000000-0000-4000-8000-000000000001',
  player: '00000000-0000-4000-8000-000000000002',
  campaign: '11111111-1111-4111-8111-111111111111',
  elena: '22222222-2222-4222-8222-222222222221',
  luna: '22222222-2222-4222-8222-222222222222',
  scene: '33333333-3333-4333-8333-333333333333',
  macro: '44444444-4444-4444-8444-444444444444',
};
function data() {
  const traits = Object.fromEntries([
    ...ATTRIBUTE_GROUPS.flatMap((g) => g[1]).map((n) => [n, 1]),
    ...SKILL_GROUPS.flatMap((g) => g[1]).map((n) => [n, 0]),
  ]);
  Object.assign(traits, {
    Destreza: 3,
    Furtividade: 3,
    Carisma: 3,
    Persuasão: 3,
    Inteligência: 3,
    Investigação: 2,
  });
  return {
    traits,
    backgrounds: { Contatos: 2 },
    disciplines: {},
    virtues: { Consciência: 3, Autocontrole: 3, Coragem: 3 },
    resources: { Humanidade: 6, 'Força de vontade': 3 },
    merits: [],
    flaws: [],
    options: [],
    bio: 'Eu conhecia as ruas desta cidade antes de conhecer seus segredos.',
  };
}
async function main() {
  await db.user.upsert({
    where: { id: IDS.gm },
    create: {
      id: IDS.gm,
      subject: IDS.gm,
      email: 'mestre@rollrift.local',
      name: 'Mateus · Mestre',
    },
    update: {},
  });
  await db.user.upsert({
    where: { id: IDS.player },
    create: {
      id: IDS.player,
      subject: IDS.player,
      email: 'jogador@rollrift.local',
      name: 'Marina · Jogadora',
    },
    update: {},
  });
  await db.systemRelease.upsert({
    where: { id: 'vampire-v20-1.0.0' },
    create: {
      id: 'vampire-v20-1.0.0',
      systemId: 'vampire',
      edition: 'V20',
      version: '1.0.0',
      name: 'Vampiro: A Máscara · V20',
      schema: { attributes: ATTRIBUTE_GROUPS, skills: SKILL_GROUPS, limits: { maxPool: 30 } },
      creationConfig: V20_CONFIG as any,
      advancementConfig: V20_ADVANCEMENT_CONFIG as any,
      diceConfig: DICE_CONFIG,
      catalog: [
        {
          id: 'silent',
          name: 'Passos silenciosos',
          type: 'Habilidade',
          description: 'Exemplo próprio para validar adição de opções à ficha.',
          requires: { Furtividade: 2 },
        },
        {
          id: 'presence',
          name: 'Presença marcante',
          type: 'Vantagem',
          description: 'Exemplo próprio de opção social.',
          requires: { Carisma: 2 },
        },
      ],
    },
    update: {},
  });
  await db.campaign.upsert({
    where: { id: IDS.campaign },
    create: {
      id: IDS.campaign,
      name: 'Noites de São Paulo',
      ownerId: IDS.gm,
      systemReleaseId: 'vampire-v20-1.0.0',
      config: {
        creation: V20_CONFIG,
        dice: DICE_CONFIG,
        advancement: V20_ADVANCEMENT_CONFIG,
      } as any,
      atmosphere: { activeTheme: 'classic', presets: {} } as any,
      sessions: { create: { number: 1 } },
    },
    update: {},
  });
  for (const [userId, role] of [
    [IDS.gm, 'GM'],
    [IDS.player, 'PLAYER'],
  ] as const)
    await db.membership.upsert({
      where: { campaignId_userId: { campaignId: IDS.campaign, userId } },
      create: { campaignId: IDS.campaign, userId, role },
      update: {},
    });
  await db.character.upsert({
    where: { id: IDS.elena },
    create: {
      id: IDS.elena,
      campaignId: IDS.campaign,
      ownerId: IDS.player,
      name: 'Elena Vasconcelos',
      data: data(),
      gmNotes: 'Uma carta sem remetente chegou ao seu refúgio.',
      creation: { mode: 'FREE', source: 'local-seed' },
    },
    update: {},
  });
  await db.character.upsert({
    where: { id: IDS.luna },
    create: {
      id: IDS.luna,
      campaignId: IDS.campaign,
      ownerId: IDS.gm,
      name: 'Luna Moreau',
      data: data(),
      gmNotes: 'Esta informação não deve aparecer para a jogadora.',
      creation: { mode: 'FREE', source: 'local-seed' },
    },
    update: {},
  });
  await db.scene.upsert({
    where: { id: IDS.scene },
    create: {
      id: IDS.scene,
      campaignId: IDS.campaign,
      name: 'Mesa sem cenário',
      active: true,
      settings: {
        unitSize: 1,
        unitName: 'unidade',
        snap: true,
        backgroundAssetId: null,
        backgroundMode: 'cover',
      },
      objects: [],
    },
    update: {},
  });
  await db.token.upsert({
    where: { id: '55555555-5555-4555-8555-555555555555' },
    create: {
      id: '55555555-5555-4555-8555-555555555555',
      sceneId: IDS.scene,
      characterId: IDS.elena,
      col: 5,
      row: 6,
    },
    update: {},
  });
  await db.macro.upsert({
    where: { id: IDS.macro },
    create: {
      id: IDS.macro,
      campaignId: IDS.campaign,
      characterId: IDS.elena,
      authorId: IDS.player,
      name: 'Entre as sombras',
      definition: { a: 'Destreza', b: 'Furtividade', bonus: 0, difficulty: 3, audience: 'PUBLIC' },
    },
    update: {},
  });
  await db.handout.upsert({
    where: { id: '66666666-6666-4666-8666-666666666666' },
    create: {
      id: '66666666-6666-4666-8666-666666666666',
      campaignId: IDS.campaign,
      name: 'Uma carta sem remetente',
      text: 'Encontre-me onde a cidade termina. Venha sem promessas.',
      shared: true,
    },
    update: {},
  });
  console.log('Seed local concluído (idempotente).');
}
main().finally(() => db.$disconnect());

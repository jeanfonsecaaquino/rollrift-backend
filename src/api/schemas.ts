import { z } from 'zod';
import { sheetEntry, normalizeEntries, entryCategory } from '../domain/sheet-entries';
import { allocationSchema, creationConfigSchema, diceConfigSchema } from '../domain/rules';
export const uuid = z.string().uuid(),
  revision = z.number().int().positive();
export const name = z.string().trim().min(1).max(100);
export const audience = z.enum(['PUBLIC', 'GM', 'BLIND']);
export const traitRecord = z
  .record(z.number().int().min(0).max(10))
  .refine(
    (o) => !Object.keys(o).some((k) => ['__proto__', 'constructor', 'prototype'].includes(k)),
    'Campo inválido',
  );
const choice = z
  .object({
    id: z.string().max(80),
    name: z.string().max(100),
    points: z.number().int().min(0).max(30),
  })
  .strict();
export const characterData = z
  .object({
    traits: traitRecord,
    backgrounds: traitRecord.default({}),
    disciplines: traitRecord.default({}),
    virtues: traitRecord.default({}),
    resources: traitRecord.default({}),
    merits: z.array(choice).max(100).default([]),
    flaws: z.array(choice).max(100).default([]),
    options: z.array(z.string().max(80)).max(100).default([]),
    bio: z.string().max(10000).default(''),
    description: z.string().max(2000).default(''),
    entries: z.array(sheetEntry).max(200).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const ids = new Set<string>(),
      names = new Set<string>();
    for (const entry of data.entries || []) {
      const key = entry.category + ':' + entry.name;
      if (ids.has(entry.id) || names.has(key))
        ctx.addIssue({ code: 'custom', message: 'Itens duplicados na ficha.' });
      ids.add(entry.id);
      names.add(key);
    }
  })
  .transform(normalizeEntries);
export const characterCreate = z.object({ name, data: characterData.optional() }).strict();
export const characterPatch = z
  .object({
    revision,
    name: name.optional(),
    data: characterData.optional(),
    gmNotes: z.string().max(10000).optional(),
    portraitAssetId: uuid.nullable().optional(),
  })
  .strict();
export const campaignCreate = z
  .object({ name, systemReleaseId: z.string().min(1).max(100) })
  .strict();
export const advancementConfigSchema = z
  .object({
    version: z.number().int().positive(),
    enabled: z.boolean(),
    categories: z
      .array(
        z
          .object({
            id: z.string().min(1).max(80),
            label: z.string().min(1).max(100),
            collection: z.enum(['traits', 'backgrounds', 'disciplines', 'virtues', 'resources']),
            fields: z.array(z.string().min(1).max(64)).min(1).max(100),
            maximum: z.number().int().min(1).max(10),
            newCost: z.number().int().min(0).max(10000),
            multiplier: z.number().int().min(0).max(10000),
          })
          .strict(),
      )
      .max(30),
  })
  .strict()
  .superRefine((c, ctx) => {
    if (new Set(c.categories.map((x) => x.id)).size !== c.categories.length)
      ctx.addIssue({ code: 'custom', message: 'Categorias de XP duplicadas.' });
    for (const category of c.categories)
      if (new Set(category.fields).size !== category.fields.length)
        ctx.addIssue({ code: 'custom', message: 'Características de XP duplicadas.' });
  });
export const configUpdate = z
  .object({
    revision,
    creation: creationConfigSchema,
    dice: diceConfigSchema,
    advancement: advancementConfigSchema.optional(),
  })
  .strict();
export const atmospherePreset = z.enum([
  'classic',
  'combat',
  'desert',
  'ice',
  'swamp',
  'forest',
  'darkness',
  'lava',
]);
export const atmosphereConfig = z
  .object({
    activeTheme: atmospherePreset,
    presets: z
      .record(
        atmospherePreset,
        z
          .object({
            musicAssetId: uuid.nullable().optional(),
            musicName: z.string().max(100).optional(),
            volume: z.number().min(0).max(1).default(0.5),
          })
          .strict(),
      )
      .default({}),
  })
  .strict();
export const atmosphereUpdate = z.object({ revision, atmosphere: atmosphereConfig }).strict();
export const sessionStart = z.object({ commandId: uuid }).strict();
export const sessionEnd = z
  .object({
    commandId: uuid,
    awards: z
      .array(z.object({ characterId: uuid, amount: z.number().int().min(0).max(1000) }).strict())
      .max(100),
  })
  .strict()
  .superRefine((b, ctx) => {
    if (new Set(b.awards.map((x) => x.characterId)).size !== b.awards.length)
      ctx.addIssue({ code: 'custom', message: 'Personagens duplicados na distribuição.' });
  });
export const experienceSpend = z
  .object({
    commandId: uuid,
    category: z.string().min(1).max(80),
    trait: z.string().min(1).max(64),
  })
  .strict();
export const macroDefinition = z
  .object({
    a: z.string().min(1).max(64),
    b: z.string().min(1).max(64),
    bonus: z.number().int().min(-10).max(10),
    difficulty: z.number().int().min(1).max(30),
    audience,
  })
  .strict();
export const macroCreate = z
  .object({ characterId: uuid, name, definition: macroDefinition })
  .strict();
export const macroPatch = z
  .object({ revision, name: name.optional(), definition: macroDefinition.optional() })
  .strict();
export const rollMacro = z
  .object({
    commandId: uuid,
    bonus: z.number().int().min(-10).max(10).default(0),
    audience: audience.optional(),
  })
  .strict();
export const rollFree = z
  .object({
    commandId: uuid,
    characterId: uuid,
    count: z.number().int().min(1).max(30),
    sides: z.number().int(),
    audience,
  })
  .strict();
export const messageCreate = z
  .object({ commandId: uuid, text: z.string().trim().min(1).max(2000), audience })
  .strict();
const point = z
  .object({ x: z.number().min(-100).max(1000), y: z.number().min(-100).max(1000) })
  .strict();
export const sceneObject = z
  .object({
    id: z.string().regex(/^[a-zA-Z0-9-]{1,80}$/),
    name,
    kind: z.enum(['tree', 'building', 'city', 'crate', 'water', 'ground', 'image', 'path']),
    x: z.number().min(-100).max(1000),
    y: z.number().min(-100).max(1000),
    w: z.number().positive().max(100),
    h: z.number().positive().max(100),
    z: z.number().int().min(0).max(400),
    rotation: z.number().min(0).max(360),
    assetId: uuid.optional(),
    points: z.array(point).max(2000).optional(),
  })
  .strict();
export const sceneSettings = z
  .object({
    unitSize: z.number().min(0.1).max(1000),
    unitName: z.string().min(1).max(20),
    snap: z.boolean(),
    backgroundAssetId: uuid.nullable(),
    backgroundMode: z.enum(['cover', 'contain', 'fill']),
  })
  .strict();
export const sceneCreate = z.object({ name, settings: sceneSettings.optional() }).strict();
export const scenePatch = z
  .object({
    revision,
    name: name.optional(),
    active: z.boolean().optional(),
    settings: sceneSettings.optional(),
    objects: z.array(sceneObject).max(200).optional(),
  })
  .strict();
export const tokenCreate = z
  .object({ characterId: uuid, col: z.number().min(0).max(1000), row: z.number().min(0).max(1000) })
  .strict();
export const tokenPatch = z
  .object({ revision, col: z.number().min(0).max(1000), row: z.number().min(0).max(1000) })
  .strict();
export const handoutCreate = z
  .object({
    name,
    text: z.string().max(10000),
    shared: z.boolean(),
    assetId: uuid.nullable().optional(),
  })
  .strict();
export const handoutPatch = handoutCreate.partial().extend({ revision }).strict();
export const draftCreate = z.object({ name, mode: z.enum(['GUIDED', 'FREE']) }).strict();
export const draftPatch = z
  .object({ revision, data: allocationSchema, name: name.optional() })
  .strict();
export const complete = z.object({ commandId: uuid, revision }).strict();
export const preference = z
  .object({
    theme: z.enum(['dark', 'light']),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    motion: z.boolean(),
    compact: z.boolean(),
    leftCollapsed: z.boolean(),
    chatCollapsed: z.boolean(),
    immersive: z.boolean(),
    layout: z.enum(['balanced', 'focus', 'history']),
    entryCategories: z.array(entryCategory).max(9).default(entryCategory.options),
  })
  .strict();
export const importRequest = z
  .object({ format: z.enum(['rollrift-v1', 'prototype-v1']), payload: z.unknown() })
  .strict();
export const exportEnvelope = z
  .object({
    format: z.literal('rollrift.character'),
    version: z.literal(1),
    systemId: z.string().max(80),
    edition: z.string().max(40),
    releaseVersion: z.string().max(40),
    character: z.object({ name, data: characterData }).strict(),
  })
  .strict();

export const entrySave = z.object({ revision, entry: sheetEntry }).strict();
export const entryDelete = z.object({ revision }).strict();
export const entryRollRequest = z
  .object({
    commandId: uuid,
    bonus: z.number().int().min(-30).max(30).default(0),
    audience: audience.optional(),
  })
  .strict();

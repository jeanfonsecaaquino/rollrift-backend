import { z } from 'zod';

export const entryCategory = z.enum([
  'backgrounds',
  'disciplines',
  'virtues',
  'resources',
  'merits',
  'flaws',
  'powers',
  'weapons',
  'equipment',
]);
const safeKey = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .refine((s) => !['__proto__', 'constructor', 'prototype'].includes(s), 'Nome inválido.');
export const rollTerm = z
  .object({
    source: z.enum([
      'traits',
      'backgrounds',
      'disciplines',
      'virtues',
      'resources',
      'entry',
      'rating',
      'fixed',
    ]),
    key: safeKey.optional(),
    value: z.number().int().min(-30).max(30).optional(),
  })
  .strict()
  .superRefine((t, ctx) => {
    if (!['rating', 'fixed'].includes(t.source) && !t.key)
      ctx.addIssue({ code: 'custom', message: 'Selecione a característica do teste.' });
    if (t.source === 'fixed' && t.value === undefined)
      ctx.addIssue({ code: 'custom', message: 'Informe o valor fixo.' });
  });
export const entryRoll = z
  .object({
    mode: z.enum(['pool', 'sum']).default('pool'),
    terms: z.array(rollTerm).min(1).max(8),
    diceCount: z.number().int().min(1).max(30).default(1),
    modifier: z.number().int().min(-30).max(30).default(0),
    target: z.number().int().min(0).max(1000).default(1),
    audience: z.enum(['PUBLIC', 'GM', 'BLIND']).default('PUBLIC'),
  })
  .strict();
export const sheetEntry = z
  .object({
    id: safeKey,
    category: entryCategory,
    name: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .refine((s) => !['__proto__', 'constructor', 'prototype'].includes(s), 'Nome inválido.'),
    rating: z.number().int().min(0).max(30).default(0),
    maxRating: z.number().int().min(1).max(30).default(5),
    description: z.string().max(10000).default(''),
    roll: entryRoll.nullable().default(null),
    shortcut: z.boolean().default(true),
    quantity: z.number().int().min(0).max(100000).default(1),
    weight: z.number().min(0).max(100000).default(0),
    equipped: z.boolean().default(false),
    damage: z.string().max(200).default(''),
    range: z.string().max(200).default(''),
  })
  .strict()
  .refine((e) => e.rating <= e.maxRating, 'O nível ultrapassa o limite de bolinhas.')
  .refine(
    (e) =>
      !['backgrounds', 'disciplines', 'virtues', 'resources'].includes(e.category) ||
      e.maxRating <= 10,
    'Esta característica permite até 10 bolinhas.',
  );
export type SheetEntry = z.infer<typeof sheetEntry>;
export type EntryRoll = z.infer<typeof entryRoll>;
const records = ['backgrounds', 'disciplines', 'virtues', 'resources'] as const;

/** Legacy sheets are materialized without altering their stored data on read. */
export function entriesFromData(data: Record<string, any>): SheetEntry[] {
  if (data.entries !== undefined) return data.entries;
  const entries: SheetEntry[] = [];
  for (const category of records)
    for (const [name, rating] of Object.entries(data[category] || {})) {
      entries.push(
        sheetEntry.parse({
          id: `${category}:${name}`,
          category,
          name,
          rating,
          maxRating: Math.max(category === 'resources' ? 10 : 5, Number(rating)),
        }),
      );
    }
  for (const category of ['merits', 'flaws'] as const)
    for (const choice of data[category] || []) {
      entries.push(
        sheetEntry.parse({
          id: `${category}:${choice.id}`,
          category,
          name: choice.name,
          rating: choice.points,
          maxRating: Math.max(5, choice.points),
        }),
      );
    }
  return entries;
}

export function normalizeEntries<T extends Record<string, any>>(data: T) {
  const entries = entriesFromData(data);
  const result: Record<string, any> = { ...data, entries };
  for (const category of records)
    result[category] = Object.fromEntries(
      entries.filter((e) => e.category === category).map((e) => [e.name, e.rating]),
    );
  for (const category of ['merits', 'flaws'] as const)
    result[category] = entries
      .filter((e) => e.category === category)
      .map((e) => ({
        id: e.id.startsWith(category + ':') ? e.id.slice(category.length + 1) : e.id,
        name: e.name,
        points: e.rating,
      }));
  return result as T & { entries: SheetEntry[] };
}

export function evaluateEntryRoll(entry: SheetEntry, data: Record<string, any>, extra = 0) {
  if (!entry.roll) throw Error('Este item não possui teste configurado.');
  const definition = entry.roll;
  const entries = entriesFromData(data);
  const terms = definition.terms.map((term) => {
    if (term.source === 'fixed') return { label: 'Valor fixo', value: term.value! };
    if (term.source === 'rating') return { label: entry.name, value: entry.rating };
    if (term.source === 'entry') {
      const referenced = entries.find((e) => e.id === term.key);
      if (!referenced) throw Error('Um item usado no teste não existe mais. Edite a rolagem.');
      return { label: referenced.name, value: referenced.rating };
    }
    const record = data[term.source];
    if (!record || !Object.hasOwn(record, term.key!))
      throw Error('Característica ausente no teste: ' + term.key);
    return { label: term.key!, value: Number(record[term.key!]) };
  });
  const combined = terms.reduce((sum, t) => sum + t.value, 0) + definition.modifier + extra;
  const count = definition.mode === 'pool' ? combined : definition.diceCount;
  if (!Number.isInteger(count) || count < 1 || count > 30)
    throw Error('O teste precisa resultar em 1 a 30 dados. Ajuste a combinação ou o modificador.');
  return {
    count,
    modifier: definition.mode === 'sum' ? combined : 0,
    terms,
    mode: definition.mode,
    target: definition.target,
    bonus: definition.modifier + extra,
  };
}

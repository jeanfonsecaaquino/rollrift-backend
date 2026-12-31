import { z } from 'zod';
import { randomInt } from 'node:crypto';
export const ATTRIBUTE_GROUPS = [
  ['Físicos', ['Força', 'Destreza', 'Vigor']],
  ['Sociais', ['Carisma', 'Manipulação', 'Aparência']],
  ['Mentais', ['Percepção', 'Inteligência', 'Raciocínio']],
] as const;
export const SKILL_GROUPS = [
  [
    'Talentos',
    [
      'Prontidão',
      'Esportes',
      'Briga',
      'Empatia',
      'Expressão',
      'Intimidação',
      'Liderança',
      'Manha',
      'Persuasão',
      'Subterfúgio',
    ],
  ],
  [
    'Perícias',
    [
      'Empatia com Animais',
      'Ofícios',
      'Condução',
      'Etiqueta',
      'Armas de Fogo',
      'Armas Brancas',
      'Performance',
      'Segurança',
      'Furtividade',
      'Sobrevivência',
    ],
  ],
  [
    'Conhecimentos',
    [
      'Acadêmicos',
      'Computador',
      'Finanças',
      'Investigação',
      'Direito',
      'Linguística',
      'Medicina',
      'Ocultismo',
      'Política',
      'Ciência',
    ],
  ],
] as const;
const names = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine((x) => !['__proto__', 'constructor', 'prototype'].includes(x)),
  )
  .min(1)
  .max(40);
const amount = z.number().int().min(0).max(100);
const option = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,50}$/),
    name: z.string().min(1).max(80),
    points: z.number().int().min(1).max(20),
  })
  .strict();
export const creationConfigSchema = z
  .object({
    id: z.string().max(80),
    edition: z.literal('V20'),
    version: z.number().int().positive(),
    label: z.string().min(1).max(100),
    attributeBudgets: z.tuple([amount, amount, amount]),
    attributeBaseline: z.number().int().min(0).max(2),
    attributeMax: z.number().int().min(3).max(5),
    skillBudgets: z.tuple([amount, amount, amount]),
    skillBaseMax: z.number().int().min(1).max(3),
    skillMax: z.number().int().min(3).max(5),
    backgroundPoints: amount,
    backgroundMax: z.number().int().min(1).max(5),
    disciplinePoints: amount,
    disciplineMax: z.number().int().min(1).max(5),
    virtuePoints: amount,
    virtueMax: z.number().int().min(1).max(5),
    freePoints: amount,
    flawCap: z.number().int().min(0).max(20),
    backgrounds: names,
    disciplines: names,
    costs: z
      .object({
        attribute: z.number().int().min(1).max(30),
        skill: z.number().int().min(1).max(30),
        background: z.number().int().min(1).max(30),
        discipline: z.number().int().min(1).max(30),
        virtue: z.number().int().min(1).max(30),
      })
      .strict(),
    resourceCosts: z
      .object({
        Humanidade: z.number().int().min(1).max(30),
        'Força de vontade': z.number().int().min(1).max(30),
      })
      .strict(),
    merits: z.array(option).max(100),
    flaws: z.array(option).max(100),
  })
  .strict()
  .superRefine((c, ctx) => {
    if (
      c.attributeBudgets.some((n) => n > 3 * (c.attributeMax - c.attributeBaseline)) ||
      c.skillBudgets.some((n) => n > 10 * c.skillBaseMax) ||
      c.backgroundPoints > c.backgroundMax * c.backgrounds.length ||
      c.disciplinePoints > c.disciplineMax * c.disciplines.length ||
      c.virtuePoints > 3 * (c.virtueMax - 1)
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Orçamento maior que a capacidade das características.',
      });
    for (const list of [c.backgrounds, c.disciplines])
      if (new Set(list).size !== list.length)
        ctx.addIssue({ code: 'custom', message: 'Nomes duplicados.' });
    for (const list of [c.merits, c.flaws])
      if (new Set(list.map((x) => x.id)).size !== list.length)
        ctx.addIssue({ code: 'custom', message: 'Opções duplicadas.' });
  });
export type CreationConfig = z.infer<typeof creationConfigSchema>;
export const V20_CONFIG: CreationConfig = {
  id: 'vampire-v20-creation',
  edition: 'V20',
  version: 1,
  label: 'Vampiro V20 · criação inicial',
  attributeBudgets: [7, 5, 3],
  attributeBaseline: 1,
  attributeMax: 5,
  skillBudgets: [13, 9, 5],
  skillBaseMax: 3,
  skillMax: 5,
  backgroundPoints: 5,
  backgroundMax: 5,
  disciplinePoints: 3,
  disciplineMax: 5,
  virtuePoints: 7,
  virtueMax: 5,
  freePoints: 15,
  flawCap: 7,
  backgrounds: ['Aliados', 'Contatos', 'Recursos', 'Refúgio'],
  disciplines: ['Disciplina de clã I', 'Disciplina de clã II', 'Disciplina de clã III'],
  costs: { attribute: 5, skill: 2, background: 1, discipline: 7, virtue: 2 },
  resourceCosts: { Humanidade: 2, 'Força de vontade': 1 },
  merits: [
    { id: 'memory', name: 'Memória apurada', points: 2 },
    { id: 'network', name: 'Rede de confiança', points: 3 },
  ],
  flaws: [
    { id: 'commitment', name: 'Compromisso inconveniente', points: 2 },
    { id: 'rival', name: 'Rival persistente', points: 3 },
  ],
};
const points = z.record(z.number().int().min(0).max(10));
const priorities = z
  .tuple([
    z.number().int().min(0).max(2),
    z.number().int().min(0).max(2),
    z.number().int().min(0).max(2),
  ])
  .refine((a) => new Set(a).size === 3, 'Prioridades devem ser distintas.');
export const allocationSchema = z
  .object({
    attrs: points,
    skills: points,
    backgrounds: points,
    disciplines: points,
    virtues: points,
    priority: priorities,
    skillPriority: priorities,
    bonus: points,
    merits: z.array(z.string().max(50)).max(100),
    flaws: z.array(z.string().max(50)).max(100),
  })
  .strict();
export type Allocation = z.infer<typeof allocationSchema>;
export function initialAllocation(c: CreationConfig): Allocation {
  return {
    attrs: Object.fromEntries(
      ATTRIBUTE_GROUPS.flatMap((g) => g[1]).map((n) => [n, c.attributeBaseline]),
    ),
    skills: Object.fromEntries(SKILL_GROUPS.flatMap((g) => g[1]).map((n) => [n, 0])),
    backgrounds: Object.fromEntries(c.backgrounds.map((n) => [n, 0])),
    disciplines: Object.fromEntries(c.disciplines.map((n) => [n, 0])),
    virtues: { Consciência: 1, Autocontrole: 1, Coragem: 1 },
    priority: [0, 1, 2],
    skillPriority: [0, 1, 2],
    bonus: {},
    merits: [],
    flaws: [],
  };
}
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export function evaluateCreation(raw: unknown, c: CreationConfig, mode = 'GUIDED') {
  const a = allocationSchema.parse(raw),
    errors: string[] = [];
  const groups = {
    attribute: a.attrs,
    skill: a.skills,
    background: a.backgrounds,
    discipline: a.disciplines,
    virtue: a.virtues,
    resource: {
      Humanidade: (a.virtues['Consciência'] || 0) + (a.virtues.Autocontrole || 0),
      'Força de vontade': a.virtues.Coragem || 0,
    },
  };
  const allowed = {
    attribute: ATTRIBUTE_GROUPS.flatMap((g) => [...g[1]]),
    skill: SKILL_GROUPS.flatMap((g) => [...g[1]]),
    background: c.backgrounds,
    discipline: c.disciplines,
    virtue: ['Consciência', 'Autocontrole', 'Coragem'],
    resource: ['Humanidade', 'Força de vontade'],
  };
  const max = {
    attribute: c.attributeMax,
    skill: c.skillMax,
    background: c.backgroundMax,
    discipline: c.disciplineMax,
    virtue: c.virtueMax,
    resource: 10,
  };
  for (const [kind, list] of Object.entries(allowed)) {
    if (kind === 'resource') continue;
    const values = groups[kind as keyof typeof groups] as Record<string, number>;
    for (const n of Object.keys(values))
      if (!list.includes(n as never)) errors.push('Característica desconhecida: ' + n);
    for (const n of list) {
      const v = values[n];
      const min = kind === 'attribute' ? c.attributeBaseline : kind === 'virtue' ? 1 : 0;
      if (v == null || v < min || v > max[kind as keyof typeof max])
        errors.push('Valor base inválido: ' + n);
      if (kind === 'skill' && mode === 'GUIDED' && v > c.skillBaseMax)
        errors.push('Habilidade inicial acima do limite: ' + n);
    }
  }
  const attrSpent = ATTRIBUTE_GROUPS.map((g) =>
      sum(g[1].map((n) => (a.attrs[n] || 0) - c.attributeBaseline)),
    ),
    skillGroupsSpent = SKILL_GROUPS.map((g) => sum(g[1].map((n) => a.skills[n] || 0))),
    backgroundSpent = sum(Object.values(a.backgrounds)),
    disciplineSpent = sum(Object.values(a.disciplines)),
    virtueSpent = sum(Object.values(a.virtues).map((v) => v - 1));
  if (mode === 'GUIDED') {
    attrSpent.forEach((v, i) => {
      if (v !== c.attributeBudgets[a.priority[i]])
        errors.push('Distribuição incompleta em ' + ATTRIBUTE_GROUPS[i][0]);
    });
    skillGroupsSpent.forEach((v, i) => {
      if (v !== c.skillBudgets[a.skillPriority[i]])
        errors.push('Distribuição incompleta em ' + SKILL_GROUPS[i][0]);
    });
    if (backgroundSpent !== c.backgroundPoints) errors.push('Complete antecedentes.');
    if (disciplineSpent !== c.disciplinePoints) errors.push('Complete disciplinas.');
    if (virtueSpent !== c.virtuePoints) errors.push('Complete virtudes.');
  }
  if (new Set(a.merits).size !== a.merits.length || new Set(a.flaws).size !== a.flaws.length)
    errors.push('Opções duplicadas.');
  for (const id of a.merits)
    if (!c.merits.some((x) => x.id === id)) errors.push('Qualidade desconhecida.');
  for (const id of a.flaws)
    if (!c.flaws.some((x) => x.id === id)) errors.push('Defeito desconhecido.');
  const flawRaw = sum(c.flaws.filter((x) => a.flaws.includes(x.id)).map((x) => x.points)),
    flawGain = Math.min(c.flawCap, flawRaw),
    meritSpent = sum(c.merits.filter((x) => a.merits.includes(x.id)).map((x) => x.points));
  if (flawRaw > c.flawCap) errors.push('Limite de defeitos excedido.');
  let bonusSpent = 0;
  const final = structuredClone(groups) as Record<string, Record<string, number>>;
  for (const [key, value] of Object.entries(a.bonus)) {
    const parts = key.split('|'),
      kind = parts[0] as keyof typeof groups,
      n = parts[1];
    if (parts.length !== 2 || !allowed[kind]?.includes(n as never)) {
      errors.push('Compra de bônus inválida: ' + key);
      continue;
    }
    const cost =
      kind === 'resource'
        ? c.resourceCosts[n as keyof typeof c.resourceCosts]
        : c.costs[kind as keyof typeof c.costs];
    bonusSpent += value * cost;
    final[kind][n] += value;
    if (final[kind][n] > max[kind]) errors.push('Limite final excedido: ' + n);
  }
  const freeAvailable = c.freePoints + flawGain,
    freeLeft = freeAvailable - meritSpent - bonusSpent;
  if (freeLeft < 0) errors.push('Saldo de bônus negativo.');
  return {
    valid: errors.length === 0,
    errors,
    ledger: {
      attrSpent,
      skillGroupsSpent,
      backgroundSpent,
      disciplineSpent,
      virtueSpent,
      flawRaw,
      flawGain,
      meritSpent,
      bonusSpent,
      freeAvailable,
      freeLeft,
    },
    data: {
      traits: { ...final.attribute, ...final.skill },
      backgrounds: final.background,
      disciplines: final.discipline,
      virtues: final.virtue,
      resources: final.resource,
      merits: c.merits.filter((x) => a.merits.includes(x.id)),
      flaws: c.flaws.filter((x) => a.flaws.includes(x.id)),
      options: [],
    },
  };
}
export const diceConfigSchema = z
  .object({
    systemId: z.string().max(80),
    label: z.string().max(100),
    version: z.number().int().positive(),
    sides: z.union([z.literal(10), z.literal(20)]),
    successAt: z.number().int().positive(),
    criticalSuccess: z.array(z.number().int().positive()).max(20),
    criticalFailure: z.array(z.number().int().positive()).max(20),
  })
  .strict()
  .superRefine((c, ctx) => {
    if (
      c.successAt > c.sides ||
      [...c.criticalSuccess, ...c.criticalFailure].some((n) => n > c.sides) ||
      c.criticalSuccess.some((n) => c.criticalFailure.includes(n))
    )
      ctx.addIssue({ code: 'custom', message: 'Faces críticas ou limite de sucesso inválidos.' });
  });
export type DiceConfig = z.infer<typeof diceConfigSchema>;
export const DICE_CONFIG: DiceConfig = {
  systemId: 'vampire-v20',
  label: 'Parada d10 · demonstração',
  version: 1,
  sides: 10,
  successAt: 6,
  criticalSuccess: [10],
  criticalFailure: [1],
};
export const V20_ADVANCEMENT_CONFIG = {
  version: 1,
  enabled: true,
  categories: [
    {
      id: 'attributes',
      label: 'Atributos',
      collection: 'traits',
      fields: ATTRIBUTE_GROUPS.flatMap((g) => [...g[1]]),
      maximum: 5,
      newCost: 0,
      multiplier: 4,
    },
    {
      id: 'abilities',
      label: 'Habilidades',
      collection: 'traits',
      fields: SKILL_GROUPS.flatMap((g) => [...g[1]]),
      maximum: 5,
      newCost: 3,
      multiplier: 2,
    },
    {
      id: 'backgrounds',
      label: 'Antecedentes',
      collection: 'backgrounds',
      fields: ['Aliados', 'Contatos', 'Recursos', 'Refúgio'],
      maximum: 5,
      newCost: 3,
      multiplier: 3,
    },
    {
      id: 'disciplines',
      label: 'Disciplinas',
      collection: 'disciplines',
      fields: ['Disciplina de clã I', 'Disciplina de clã II', 'Disciplina de clã III'],
      maximum: 5,
      newCost: 10,
      multiplier: 7,
    },
    {
      id: 'virtues',
      label: 'Virtudes',
      collection: 'virtues',
      fields: ['Consciência', 'Autocontrole', 'Coragem'],
      maximum: 5,
      newCost: 2,
      multiplier: 2,
    },
    {
      id: 'resources',
      label: 'Recursos',
      collection: 'resources',
      fields: ['Humanidade', 'Força de vontade'],
      maximum: 10,
      newCost: 2,
      multiplier: 1,
    },
  ],
};
export const classify = (n: number, c: DiceConfig) =>
  c.criticalFailure.includes(n)
    ? 'critical-failure'
    : c.criticalSuccess.includes(n)
      ? 'critical-success'
      : n >= c.successAt
        ? 'success'
        : 'neutral';
export function resolveDice(
  count: number,
  c: DiceConfig,
  random: (min: number, max: number) => number = randomInt,
) {
  if (!Number.isInteger(count) || count < 1 || count > 30)
    throw Error('Pool deve estar entre 1 e 30.');
  const faces = Array.from({ length: count }, () => random(1, c.sides + 1));
  if (faces.some((n) => !Number.isInteger(n) || n < 1 || n > c.sides))
    throw Error('Fonte de dados inválida.');
  const classifications = faces.map((n) => classify(n, c));
  return {
    faces,
    classifications,
    successes: classifications.filter((k) => k === 'success' || k === 'critical-success').length,
    rulesSnapshot: structuredClone(c),
  };
}

import {
  DICE_CONFIG,
  V20_CONFIG,
  initialAllocation,
  evaluateCreation,
  resolveDice,
  classify,
  creationConfigSchema,
} from './rules';
function allocated() {
  const a = initialAllocation(V20_CONFIG);
  const groups = [
    ['Força', 'Destreza', 'Vigor'],
    ['Carisma', 'Manipulação', 'Aparência'],
    ['Percepção', 'Inteligência', 'Raciocínio'],
  ];
  groups.forEach((names, i) => {
    let points = V20_CONFIG.attributeBudgets[i];
    for (const n of names) {
      const add = Math.min(4, points);
      a.attrs[n] += add;
      points -= add;
    }
  });
  const skillNames = [
    Object.keys(a.skills).slice(0, 10),
    Object.keys(a.skills).slice(10, 20),
    Object.keys(a.skills).slice(20, 30),
  ];
  skillNames.forEach((names, i) => {
    let p = V20_CONFIG.skillBudgets[i];
    for (const n of names) {
      a.skills[n] = Math.min(3, p);
      p -= a.skills[n];
    }
  });
  a.backgrounds.Aliados = 5;
  a.disciplines['Disciplina de clã I'] = 3;
  a.virtues = { Consciência: 5, Autocontrole: 4, Coragem: 1 };
  return a;
}
describe('V20 creation ledger', () => {
  it('validates separate 7/5/3 and 13/9/5 base allowances', () => {
    const result = evaluateCreation(allocated(), V20_CONFIG);
    expect(result.valid).toBe(true);
    expect(result.ledger.freeLeft).toBe(15);
    expect(result.ledger.skillGroupsSpent).toEqual([13, 9, 5]);
  });
  it('charges qualities and category-specific bonus costs only once', () => {
    const a = allocated();
    a.flaws = ['commitment'];
    a.merits = ['memory'];
    a.bonus = {
      'attribute|Vigor': 1,
      'skill|Furtividade': 1,
      'background|Contatos': 1,
      'discipline|Disciplina de clã II': 1,
    };
    const r = evaluateCreation(a, V20_CONFIG);
    expect(r.valid).toBe(true);
    expect(r.ledger).toMatchObject({ flawGain: 2, meritSpent: 2, bonusSpent: 15, freeLeft: 0 });
    expect(r.data.traits.Vigor).toBe(2);
  });
  it('rejects bonus debt and unknown purchases', () => {
    const a = allocated();
    a.bonus = { 'attribute|Vigor': 4, 'attribute|inventado': 1 };
    expect(evaluateCreation(a, V20_CONFIG).valid).toBe(false);
  });
  it('rejects duplicate priorities and merits', () => {
    const a = allocated();
    a.priority = [0, 0, 2];
    expect(() => evaluateCreation(a, V20_CONFIG)).toThrow();
    const b = allocated();
    b.merits = ['memory', 'memory'];
    expect(evaluateCreation(b, V20_CONFIG).valid).toBe(false);
  });
  it('does not derive humanity again from bonus virtues', () => {
    const a = allocated();
    a.bonus = { 'virtue|Coragem': 1 };
    const r = evaluateCreation(a, V20_CONFIG);
    expect(r.data.virtues.Coragem).toBe(2);
    expect(r.data.resources['Força de vontade']).toBe(1);
  });
  it('rejects impossible profile budgets', () => {
    expect(
      creationConfigSchema.safeParse({ ...V20_CONFIG, attributeBudgets: [99, 5, 3] }).success,
    ).toBe(false);
  });
  it('allows initial free-mode sheet without requiring all allowances', () =>
    expect(evaluateCreation(initialAllocation(V20_CONFIG), V20_CONFIG, 'FREE').valid).toBe(true));
});
describe('dice profiles', () => {
  it('classifies 10 and 1 without overriding ordinary successes', () => {
    expect(classify(10, DICE_CONFIG)).toBe('critical-success');
    expect(classify(1, DICE_CONFIG)).toBe('critical-failure');
    expect(classify(7, DICE_CONFIG)).toBe('success');
  });
  it('supports d20 and preserves the original snapshot', () => {
    const c = { ...DICE_CONFIG, sides: 20 as const, criticalSuccess: [20], successAt: 11 };
    let i = 0;
    const values = [1, 10, 20];
    const r = resolveDice(3, c, () => values[i++]);
    expect(r.classifications).toEqual(['critical-failure', 'neutral', 'critical-success']);
    c.criticalSuccess = [19];
    expect(r.rulesSnapshot.criticalSuccess).toEqual([20]);
  });
  it('rejects excessive pools', () => expect(() => resolveDice(31, DICE_CONFIG)).toThrow());
});

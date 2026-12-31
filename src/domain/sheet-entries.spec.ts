import { entriesFromData, normalizeEntries, sheetEntry, evaluateEntryRoll } from './sheet-entries';
import { characterData } from '../api/schemas';

const legacy = {
  traits: { Destreza: 3, Furtividade: 2 },
  backgrounds: { Contatos: 2 },
  disciplines: {},
  virtues: { Coragem: 3 },
  resources: { Humanidade: 6 },
  merits: [{ id: 'original', name: 'Exemplo', points: 2 }],
  flaws: [],
  options: [],
  bio: 'História preservada',
};
describe('Itens descritivos de ficha', () => {
  it('converte fichas antigas sem descartar valores, opções ou texto', () => {
    const converted = characterData.parse(legacy);
    expect(converted.backgrounds).toEqual(legacy.backgrounds);
    expect(converted.virtues).toEqual(legacy.virtues);
    expect(converted.resources).toEqual(legacy.resources);
    expect(converted.merits).toEqual(legacy.merits);
    expect(converted.bio).toBe(legacy.bio);
    expect(entriesFromData(converted)).toHaveLength(4);
    expect(characterData.parse(converted)).toEqual(converted);
  });
  it('sincroniza as bolinhas com as características existentes e preserva inventário', () => {
    const data = normalizeEntries(legacy);
    data.entries.find((e) => e.name === 'Contatos')!.rating = 4;
    data.entries.push(
      sheetEntry.parse({
        id: 'weapon',
        category: 'weapons',
        name: 'Arma de treino',
        quantity: 2,
        weight: 1.5,
        damage: 'Treino',
        equipped: true,
      }),
    );
    const parsed = characterData.parse(data);
    expect(parsed.backgrounds.Contatos).toBe(4);
    expect(parsed.entries.find((e) => e.id === 'weapon')).toMatchObject({
      quantity: 2,
      weight: 1.5,
      equipped: true,
    });
  });
  it('rejeita itens duplicados, nomes reservados e níveis fora do limite', () => {
    const entry = sheetEntry.parse({ id: 'a', category: 'powers', name: 'Exemplo' });
    expect(() => characterData.parse({ ...legacy, entries: [entry, entry] })).toThrow();
    expect(() => sheetEntry.parse({ ...entry, name: 'constructor' })).toThrow();
    expect(() => sheetEntry.parse({ ...entry, rating: 6, maxRating: 5 })).toThrow();
    expect(() => sheetEntry.parse({ ...entry, category: 'backgrounds', maxRating: 30 })).toThrow();
  });
  it('combina atributos, nível do item e valores fixos numa parada', () => {
    const entry = sheetEntry.parse({
      id: 'power',
      category: 'powers',
      name: 'Teste combinado',
      rating: 2,
      roll: {
        terms: [
          { source: 'traits', key: 'Destreza' },
          { source: 'rating' },
          { source: 'fixed', value: 1 },
        ],
        modifier: -1,
      },
    });
    expect(evaluateEntryRoll(entry, legacy, 2)).toMatchObject({
      count: 7,
      modifier: 0,
      mode: 'pool',
      bonus: 1,
    });
  });
  it('combina modificadores com um dado para sistemas de soma', () => {
    const entry = sheetEntry.parse({
      id: 'weapon',
      category: 'weapons',
      name: 'Ataque',
      roll: {
        mode: 'sum',
        diceCount: 1,
        terms: [
          { source: 'traits', key: 'Destreza' },
          { source: 'traits', key: 'Furtividade' },
        ],
        modifier: 2,
        target: 15,
      },
    });
    expect(evaluateEntryRoll(entry, legacy, -1)).toMatchObject({
      count: 1,
      modifier: 6,
      target: 15,
      mode: 'sum',
    });
  });
  it('resolve referências a outros itens e rejeita referências ausentes e paradas inválidas', () => {
    const data = normalizeEntries(legacy);
    const entry = sheetEntry.parse({
      id: 'a',
      category: 'powers',
      name: 'Ação',
      roll: { terms: [{ source: 'entry', key: 'virtues:Coragem' }] },
    });
    expect(evaluateEntryRoll(entry, data).count).toBe(3);
    expect(() => evaluateEntryRoll(entry, { ...data, entries: [] })).toThrow('não existe mais');
    expect(() =>
      evaluateEntryRoll(
        { ...entry, roll: { ...entry.roll!, terms: [{ source: 'traits', key: 'Ausente' }] } },
        data,
      ),
    ).toThrow('ausente');
    expect(() => evaluateEntryRoll(entry, data, -30)).toThrow('1 a 30');
  });
});

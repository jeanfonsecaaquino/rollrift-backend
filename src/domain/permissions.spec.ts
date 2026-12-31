import { characterAccess, projectRoll, projectMessage } from './permissions';
describe('resource authorization', () => {
  const character = {
    ownerId: 'owner',
    grants: [
      { userId: 'reader', access: 'READ' },
      { userId: 'controller', access: 'CONTROL' },
    ],
  };
  it('separates read from control', () => {
    expect(characterAccess(character, 'reader', 'PLAYER')).toBe('READ');
    expect(characterAccess(character, 'controller', 'PLAYER')).toBe('CONTROL');
    expect(characterAccess(character, 'outsider', 'PLAYER')).toBe('NONE');
  });
  it('gives campaign masters full access', () =>
    expect(characterAccess(character, 'gm', 'GM')).toBe('CONTROL'));
  it('never exposes blind faces to the author', () => {
    const r = {
      id: 'r',
      authorId: 'owner',
      audience: 'BLIND',
      result: { faces: [10], secret: 'hidden' },
    };
    expect(projectRoll(r, 'owner', 'PLAYER')).not.toHaveProperty('result');
    expect(projectRoll(r, 'other', 'PLAYER')).toBeNull();
    expect(projectRoll(r, 'gm', 'GM')).toHaveProperty('result');
  });
  it('reserves private messages', () =>
    expect(
      projectMessage({ authorId: 'author', audience: 'GM', text: 'secret' }, 'other', 'PLAYER'),
    ).toBeNull());
});

export type Viewer = { id: string; realmRoles: string[] };
export function characterAccess(
  character: { ownerId: string; grants?: { userId: string; access: string }[] },
  userId: string,
  role: string,
) {
  if (role === 'GM' || character.ownerId === userId) return 'CONTROL';
  return character.grants?.find((g) => g.userId === userId)?.access || 'NONE';
}
export function projectRoll(
  roll: { authorId: string; audience: string; [key: string]: unknown },
  userId: string,
  role: string,
) {
  if (
    role === 'GM' ||
    roll.audience === 'PUBLIC' ||
    (roll.audience === 'GM' && roll.authorId === userId)
  )
    return roll;
  if (roll.audience === 'BLIND' && roll.authorId === userId)
    return {
      id: roll.id,
      commandId: roll.commandId,
      name: roll.name,
      audience: 'BLIND',
      createdAt: roll.createdAt,
      hidden: true,
    };
  return null;
}
export function projectMessage(
  message: { authorId: string; audience: string; [key: string]: unknown },
  userId: string,
  role: string,
) {
  return role === 'GM' ||
    message.audience === 'PUBLIC' ||
    (message.audience === 'GM' && message.authorId === userId)
    ? message
    : null;
}

import type { Prisma } from '@prisma/client';

export async function activeSessionId(
  transaction: Prisma.TransactionClient,
  campaignId: string,
): Promise<string | null> {
  const session = await transaction.playSession.findFirst({
    where: { campaignId, endedAt: null },
    select: { id: true },
  });

  return session?.id ?? null;
}

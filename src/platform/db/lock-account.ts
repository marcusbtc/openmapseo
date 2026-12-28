import type { Prisma } from "@/generated/prisma/client";

export function lockAccount(tx: Pick<Prisma.TransactionClient, "$executeRaw">, accountId: string): Promise<number> {
  return tx.$executeRaw`UPDATE contas SET nome = nome WHERE id = ${accountId}`;
}

import type { PrismaClient } from "@/generated/prisma/client";

export type Read = { model: string; operation: string; args: string; found: string };

const reads: Read[] = [];
const READING = /^(find|count|aggregate|groupBy)/;

export function recordReads(client: PrismaClient) {
  return client.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const found: unknown = await query(args);
          if (READING.test(operation)) reads.push({ model, operation, args: JSON.stringify(args ?? {}), found: JSON.stringify(found ?? null, (_, value: unknown) => (typeof value === "bigint" ? String(value) : value)) });
          return found;
        },
      },
    },
  });
}

export async function readsOf<T>(run: () => Promise<T>): Promise<{ result: T; reads: Read[] }> {
  reads.length = 0;
  const result = await run();
  return { result, reads: [...reads] };
}

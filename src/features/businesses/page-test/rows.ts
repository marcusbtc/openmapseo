import { db } from "@/platform/db/db";

type Field = { name: string; dbName?: string | null; kind: string; type: string };
type Model = { dbName?: string | null; fields: Field[] };
type Column = { name: string; notnull: bigint | number; dflt_value: string | null };
type Table = { create(input: { data: Record<string, unknown> }): Promise<unknown> };

const SAMPLE: Record<string, unknown> = { Int: 1, BigInt: 1n, Float: 1, Boolean: false, DateTime: new Date(), Json: [] };
const LINKS = ["accountId", "profileId", "userId"];
const ONE_PER_ACCOUNT = ["OnboardingAnswers"];

const { models } = (db as unknown as { _runtimeDataModel: { models: Record<string, Model> } })._runtimeDataModel;

const BUSINESS_MODELS = Object.keys(models).filter((name) => !ONE_PER_ACCOUNT.includes(name) && ["accountId", "profileId"].every((field) => models[name]!.fields.some((item) => item.name === field)));

async function neededFields(name: string): Promise<Field[]> {
  const { dbName, fields } = models[name]!;
  const columns = await db.$queryRawUnsafe<Column[]>(`PRAGMA table_info("${dbName ?? name}")`);
  const required = new Set(columns.filter((column) => Number(column.notnull) === 1 && column.dflt_value === null).map((column) => column.name));
  return fields.filter((field) => field.name !== "id" && field.kind !== "object" && (LINKS.includes(field.name) || required.has(field.dbName ?? field.name)));
}

export async function addBusinessRows(accountId: string, profileIds: readonly string[], userId: string): Promise<void> {
  const ready = await Promise.all(BUSINESS_MODELS.map(async (name) => ({ name, fields: await neededFields(name) })));
  await db.$executeRawUnsafe("PRAGMA foreign_keys = OFF");
  for (const profileId of profileIds) {
    const known: Record<string, string> = { accountId, profileId, userId };
    for (const { name, fields } of ready) {
      const data = Object.fromEntries(fields.map((field) => [field.name, known[field.name] ?? SAMPLE[field.type] ?? `${field.name}-${profileId}`]));
      await (db as unknown as Record<string, Table>)[name[0]!.toLowerCase() + name.slice(1)]!.create({ data });
    }
  }
  await db.$executeRawUnsafe("PRAGMA foreign_keys = ON");
}

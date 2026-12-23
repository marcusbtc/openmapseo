import "server-only";

import { encrypt, decrypt } from "@/platform/crypto/crypto";
import { GROUPS, group, provider, type Field, type GroupId } from "@/features/settings/integration-catalog";
import { db } from "@/platform/db/db";

export type ConfigValues = Record<string, string>;

const INTEGRATION_PREFIX = "integration.";
const ACTIVE_PREFIX = "active.";
const GENERAL_KEY = "general";

const integrationKey = (groupId: GroupId, providerId: string) => `${INTEGRATION_PREFIX}${groupId}.${providerId}`;
const activeKey = (groupId: GroupId) => `${ACTIVE_PREFIX}${groupId}`;

async function readRaw(key: string): Promise<string | null> {
  return (await db.config.findUnique({ where: { key: key } }))?.value ?? null;
}

async function writeRaw(key: string, value: string) {
  await db.config.upsert({ where: { key: key }, update: { value: value }, create: { key: key, value: value } });
}

function parseObject(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function storedField(stored: Record<string, unknown>, field: Field): string {
  const value = stored[field.id] ?? (field.storedAs ? stored[field.storedAs] : undefined);
  return typeof value === "string" ? value : "";
}

function fromEnvironment(groupId: GroupId, providerId: string): ConfigValues | null {
  if (groupId === "email" && providerId === "resend" && process.env.RESEND_API_KEY) {
    return { apiKey: process.env.RESEND_API_KEY, sender: process.env.EMAIL_FROM ?? "" };
  }
  return null;
}

export async function readIntegration(groupId: GroupId, providerId: string): Promise<ConfigValues | null> {
  const raw = await readRaw(integrationKey(groupId, providerId));
  if (!raw) return fromEnvironment(groupId, providerId);
  const stored = parseObject(raw);
  const values: ConfigValues = {};
  for (const field of provider(groupId, providerId)?.fields ?? []) {
    const value = storedField(stored, field);
    values[field.id] = field.secret && value ? ((await decrypt(value)) ?? "") : value;
  }
  return values;
}

export async function activeProvider(groupId: GroupId): Promise<{ id: string; values: ConfigValues } | null> {
  const definition = group(groupId);
  const fallback = definition.multiple ? null : definition.providers[0].id;
  const id = (await readRaw(activeKey(groupId))) ?? fallback;
  if (!id) return null;
  const values = await readIntegration(groupId, id);
  return values ? { id, values } : null;
}

export async function saveIntegration(groupId: GroupId, providerId: string, input: ConfigValues) {
  const definition = provider(groupId, providerId);
  if (!definition) throw new Error(`Unknown provider ${groupId}.${providerId}`);
  const current = (await readIntegration(groupId, providerId)) ?? {};
  const output: ConfigValues = {};
  for (const field of definition.fields) {
    const value = (input[field.id] ?? "").trim();
    if (!field.secret) {
      output[field.id] = value;
      continue;
    }
    const secret = value || current[field.id] || "";
    output[field.id] = secret ? await encrypt(secret) : "";
  }
  await writeRaw(integrationKey(groupId, providerId), JSON.stringify(output));
  if (group(groupId).multiple) await writeRaw(activeKey(groupId), providerId);
}

export async function removeIntegration(groupId: GroupId, providerId: string) {
  await db.config.deleteMany({ where: { key: integrationKey(groupId, providerId) } });
  if ((await readRaw(activeKey(groupId))) !== providerId) return;
  const others = group(groupId).providers.map((other) => integrationKey(groupId, other.id));
  const next = await db.config.findFirst({ where: { key: { in: others } }, orderBy: { key: "asc" }, select: { key: true } });
  if (next) await writeRaw(activeKey(groupId), next.key.split(".")[2]);
  else await db.config.deleteMany({ where: { key: activeKey(groupId) } });
}

export type FieldSummary = { id: string; filled: boolean; display: string };
export type IntegrationSummary = Record<string, { active: string | null; providers: Record<string, Record<string, FieldSummary>> }>;

async function deleteRemovedGroups() {
  const live = GROUPS.map((g) => g.id as string);
  const rows = await db.config.findMany({ where: { OR: [{ key: { startsWith: INTEGRATION_PREFIX } }, { key: { startsWith: ACTIVE_PREFIX } }] }, select: { key: true } });
  const dead = rows.map((row) => row.key).filter((key) => !live.includes(key.split(".")[1]));
  if (dead.length) await db.config.deleteMany({ where: { key: { in: dead } } });
}

async function summarizeField(field: Field, value: string): Promise<FieldSummary> {
  if (!field.secret) return { id: field.id, filled: value !== "", display: value };
  const plain = value ? ((await decrypt(value)) ?? "") : "";
  return { id: field.id, filled: !!plain, display: plain ? `••••${plain.slice(-4)}` : "" };
}

export async function integrationSummary(): Promise<IntegrationSummary> {
  await deleteRemovedGroups();
  const integrations = await db.config.findMany({ where: { key: { startsWith: INTEGRATION_PREFIX } } });
  const actives = await db.config.findMany({ where: { key: { startsWith: ACTIVE_PREFIX } } });
  const summary: IntegrationSummary = {};
  for (const g of GROUPS) {
    summary[g.id] = { active: actives.find((row) => row.key === activeKey(g.id))?.value ?? null, providers: {} };
    if (!g.multiple && integrations.some((row) => row.key === integrationKey(g.id, g.providers[0].id))) summary[g.id].active = g.providers[0].id;
  }
  for (const row of integrations) {
    const [, groupId, providerId] = row.key.split(".") as [string, GroupId, string];
    const definition = provider(groupId, providerId);
    if (!definition || !summary[groupId]) continue;
    const stored = parseObject(row.value);
    const fields: Record<string, FieldSummary> = {};
    for (const field of definition.fields) fields[field.id] = await summarizeField(field, storedField(stored, field));
    summary[groupId].providers[providerId] = fields;
  }
  return summary;
}

export type GeneralConfig = { systemName: string; appUrl: string };
const DEFAULT_GENERAL: GeneralConfig = { systemName: "Open Map SEO", appUrl: "" };

function readGeneral(stored: Record<string, unknown>): GeneralConfig {
  const systemName = stored.systemName ?? stored.nomeSistema;
  return {
    systemName: typeof systemName === "string" && systemName ? systemName : DEFAULT_GENERAL.systemName,
    appUrl: typeof stored.appUrl === "string" ? stored.appUrl : DEFAULT_GENERAL.appUrl,
  };
}

export async function generalConfig(): Promise<GeneralConfig> {
  return readGeneral(parseObject(await readRaw(GENERAL_KEY)));
}

export async function saveGeneralConfig(changes: Partial<GeneralConfig>) {
  await writeRaw(GENERAL_KEY, JSON.stringify({ ...(await generalConfig()), ...changes }));
}

export async function configuredUrl(): Promise<string> {
  return ((await generalConfig()).appUrl || process.env.APP_URL || "").replace(/\/+$/, "");
}

export async function publicUrl(request?: Request): Promise<string> {
  const configured = await configuredUrl();
  if (configured) return configured;
  const headers = request?.headers ?? (await import("next/headers").then((m) => m.headers()).catch(() => null));
  const host = headers?.get("x-forwarded-host") ?? headers?.get("host");
  if (!headers || !host) return "http://localhost:3000";
  const local = host.startsWith("localhost") || host.startsWith("127.");
  return `${headers.get("x-forwarded-proto") ?? (local ? "http" : "https")}://${host}`;
}

export async function isInstalled() {
  return (await db.user.count()) > 0;
}

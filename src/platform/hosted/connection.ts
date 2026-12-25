import "server-only";

import { decrypt, encrypt } from "@/platform/crypto/crypto";
import { db } from "@/platform/db/db";

import { hostedAddress, hostedOffered } from "./address";
import { isHostedService, type HostedService } from "./state";

const CONNECTION = "hosted.connection";
const SERVICES = "hosted.services";
export const ACCOUNT = "hosted.account";

export type HostedConnection = {
  base: string;
  kind: "oauth" | "key";
  token: string;
  refreshToken: string | null;
  clientId: string | null;
  expiresAt: number | null;
  ended: boolean;
  renewingAt: number | null;
};

export type StoredConnection = { raw: string; connection: HostedConnection };

export async function readRow(key: string): Promise<{ raw: string; value: Record<string, unknown> } | null> {
  const raw = (await db.config.findUnique({ where: { key } }))?.value;
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" ? { raw, value: value as Record<string, unknown> } : null;
  } catch {
    return null;
  }
}

export async function writeRow(key: string, value: object): Promise<void> {
  const text = JSON.stringify(value);
  await db.config.upsert({ where: { key }, update: { value: text }, create: { key, value: text } });
}

const secretOf = async (value: unknown) => (typeof value === "string" && value ? await decrypt(value) : null);
const numberOf = (value: unknown) => (typeof value === "number" ? value : null);

async function sealed(connection: HostedConnection): Promise<string> {
  const { token, refreshToken, ...rest } = connection;
  return JSON.stringify({ ...rest, token: await encrypt(token), refreshToken: refreshToken ? await encrypt(refreshToken) : null });
}

export async function readConnection(): Promise<StoredConnection | null> {
  if (!hostedOffered()) return null;
  const row = await readRow(CONNECTION);
  if (!row || row.value.base !== hostedAddress()) return null;
  const { value } = row;
  const [token, refreshToken] = await Promise.all([secretOf(value.token), secretOf(value.refreshToken)]);
  return {
    raw: row.raw,
    connection: {
      base: hostedAddress(),
      kind: value.kind === "key" ? "key" : "oauth",
      token: token ?? "",
      refreshToken,
      clientId: typeof value.clientId === "string" ? value.clientId : null,
      expiresAt: numberOf(value.expiresAt),
      ended: value.ended === true || !token,
      renewingAt: numberOf(value.renewingAt),
    },
  };
}

export async function saveConnection(connection: HostedConnection): Promise<void> {
  const value = await sealed(connection);
  await db.config.upsert({ where: { key: CONNECTION }, update: { value }, create: { key: CONNECTION, value } });
}

export async function replaceConnection({ raw, connection }: StoredConnection, change: Partial<HostedConnection>): Promise<StoredConnection | null> {
  const next = { ...connection, ...change };
  const value = await sealed(next);
  const { count } = await db.config.updateMany({ where: { key: CONNECTION, value: raw }, data: { value } });
  return count ? { raw: value, connection: next } : null;
}

export async function forgetConnection(): Promise<void> {
  await db.config.deleteMany({ where: { key: { in: [CONNECTION, SERVICES, ACCOUNT] } } });
}

export async function readServices(): Promise<HostedService[] | null> {
  const row = await readRow(SERVICES);
  return row && Array.isArray(row.value.on) ? row.value.on.filter(isHostedService) : null;
}

export async function saveServices(on: readonly HostedService[]): Promise<void> {
  await writeRow(SERVICES, { on });
}

import "server-only";

import { ownImageAi, ownTextAi } from "@/platform/ai/saved";
import { ownDataForSeoCredentials } from "@/platform/dataforseo/client";
import { keepAccount, loadHostedState } from "@/platform/hosted/account";
import { hostedAddress, hostedOffered } from "@/platform/hosted/address";
import { forgetConnection, readConnection, readServices, saveConnection, saveServices, type HostedConnection } from "@/platform/hosted/connection";
import { askAs, type HostedFailure } from "@/platform/hosted/request";
import { revokeAccess } from "@/platform/hosted/sign-in";
import { HOSTED_SERVICES, type HostedService } from "@/platform/hosted/state";

const ACCOUNT_TIMEOUT_MS = 15_000;
const ACCOUNT_KEY = /^oms_\S{16,200}$/;

export type OwnServices = Record<HostedService, boolean>;
export type ConnectFailure = "off" | "key" | "permission" | "down";
export type ConnectResult = { ok: true; account: string } | { ok: false; failure: ConnectFailure };

export async function ownServices(): Promise<OwnServices> {
  const [text, image] = await Promise.all([ownTextAi(), ownImageAi()]);
  return { data: ownDataForSeoCredentials() !== null, text: text !== null, image: image !== null };
}

async function firstChoice(): Promise<HostedService[]> {
  const own = await ownServices();
  return HOSTED_SERVICES.filter((service) => !own[service]);
}

function failureOf({ kind, code }: HostedFailure): ConnectFailure {
  if (kind !== "refused") return "down";
  if (code === "missing_scope") return "permission";
  return code === "invalid_token" ? "key" : "down";
}

export async function connectWith(connection: HostedConnection): Promise<ConnectResult> {
  if (!hostedOffered()) return { ok: false, failure: "off" };
  const answer = await askAs(connection, "account", { timeoutMs: ACCOUNT_TIMEOUT_MS });
  if (!answer.ok) return { ok: false, failure: failureOf(answer.failure) };
  const before = await readConnection();
  const chosen = (await readServices()) ?? (await firstChoice());
  await saveConnection(connection);
  await saveServices(chosen);
  await loadHostedState();
  const { name } = await keepAccount(answer.body);
  if (before) await revokeAccess(before.connection);
  return { ok: true, account: name };
}

export async function connectWithKey(typed: string): Promise<ConnectResult> {
  const token = typed.trim();
  if (!ACCOUNT_KEY.test(token)) return { ok: false, failure: "key" };
  return connectWith({ base: hostedAddress(), kind: "key", token, refreshToken: null, clientId: null, expiresAt: null, ended: false, renewingAt: null });
}

export async function chooseServices(on: readonly HostedService[]): Promise<void> {
  if (!(await readConnection())) return;
  await saveServices(HOSTED_SERVICES.filter((service) => on.includes(service)));
  await loadHostedState();
}

const RUN_BY_AI_KEY: Record<string, readonly HostedService[]> = { gemini: ["text", "image"] };

export async function preferOwnAi(providerId: string): Promise<void> {
  const taken = RUN_BY_AI_KEY[providerId] ?? ["text"];
  const on = (await readServices()) ?? [];
  if (on.some((service) => taken.includes(service))) await chooseServices(on.filter((service) => !taken.includes(service)));
}

export async function disconnect(): Promise<void> {
  const stored = await readConnection();
  await forgetConnection();
  await loadHostedState();
  if (stored) await revokeAccess(stored.connection);
}

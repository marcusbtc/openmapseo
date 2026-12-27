import { after } from "node:test";

import type { HostedConnection } from "./connection";
import type { HostedService } from "./state";
import { allowOnly, hosted, requestsElsewhere, resetHosted, startHostedServer } from "./test-server";

export const { db, payingAccount, balanceOf, movementsOf } = await import("@/platform/credits/test-ledger");
process.env.BILLING = "off";
const { forgetConnection, saveConnection, saveServices } = await import("./connection");
const { loadHostedState, readHostedAccount } = await import("./account");
const server = await startHostedServer();

export const HOSTED_BASE = server.base;
allowOnly(server.base);

after(server.stop);

export const connection = (change: Partial<HostedConnection> = {}): HostedConnection => ({ base: server.base, kind: "oauth", token: hosted.token, refreshToken: hosted.refreshToken, clientId: "client-1", expiresAt: Date.now() + 3_600_000, ended: false, renewingAt: null, ...change });

type World = { services?: readonly HostedService[]; stored?: Partial<HostedConnection>; server?: Partial<typeof hosted> };

export async function connectedInstall({ services = ["data", "text", "image"], stored = {}, server: change = {} }: World = {}): Promise<void> {
  resetHosted(change);
  requestsElsewhere.length = 0;
  await forgetConnection();
  await saveConnection(connection(stored));
  await saveServices(services);
  await loadHostedState();
  await readHostedAccount();
  hosted.seen = [];
}

export async function plainInstall(): Promise<void> {
  resetHosted();
  await forgetConnection();
  await loadHostedState();
}

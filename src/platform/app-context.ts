import "server-only";

import { cache } from "react";

import { getAppSession, type AppSession } from "@/platform/auth/app-session";

export function nowMs(): number {
  return Date.now();
}

export type Context = {
  accountId: string | null;
  admin: boolean;
};

export function contextOf({ accountId, admin }: AppSession): Context {
  return { accountId, admin };
}

export const context = cache(async (): Promise<Context> => contextOf(await getAppSession()));

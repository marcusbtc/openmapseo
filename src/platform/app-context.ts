import "server-only";

import { cache } from "react";

import { getAppSession, type AppSession } from "@/platform/auth/app-session";
import { prisma } from "@/platform/db/prisma";

export function nowMs(): number {
  return Date.now();
}

export type Context = {
  accountId: string | null;
  businessName: string;
  city: string;
  admin: boolean;
};

async function primaryProfile(accountId: string) {
  return prisma.googleProfile.findFirst({
    where: { accountId, active: true },
    orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
    select: { name: true, city: true },
  });
}

export function contextOf(session: AppSession, profile: { name: string; city: string | null } | null): Context {
  return {
    accountId: session.accountId,
    businessName: profile?.name || session.accountName || "",
    city: profile?.city || "",
    admin: session.admin,
  };
}

export const context = cache(async (): Promise<Context> => {
  const session = await getAppSession();
  return contextOf(session, session.accountId ? await primaryProfile(session.accountId) : null);
});

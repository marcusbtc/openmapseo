import "server-only";

import { cache } from "react";

import { getAppSession } from "@/platform/auth/app-session";
import { prisma } from "@/platform/db/prisma";

const SAMPLE_BUSINESS = { name: "Studio Aurora Estética", city: "Muriaé, MG" } as const;
const SAMPLE_FIRST_NAME = "Ana";

export function nowMs(): number {
  return Date.now();
}

export type Context = {
  accountId: string | null;
  firstName: string;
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

export const context = cache(async (): Promise<Context> => {
  const session = await getAppSession();
  const accountId = session.accountId;
  const profile = accountId ? await primaryProfile(accountId) : null;
  return {
    accountId,
    firstName: session.firstName || SAMPLE_FIRST_NAME,
    businessName: profile?.name || session.accountName || SAMPLE_BUSINESS.name,
    city: profile?.city || (accountId ? "" : SAMPLE_BUSINESS.city),
    admin: session.admin,
  };
});

import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/prisma";

export type AppSession = {
  accountId: string | null;
  firstName: string;
  accountName: string | null;
  admin: boolean;
};

async function accountNameOf(accountId: string): Promise<string | null> {
  const account = await prisma.account.findUnique({
    where: { id: accountId },
    select: { name: true },
  });
  return account ? account.name : null;
}

export const getAppSession = cache(async (): Promise<AppSession> => {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const admin = session.user.role === "SUPER_ADMIN";
  const firstName = (session.user.name ?? "").trim().split(/\s+/)[0] ?? "";
  const accountId = session.user.accountId ?? null;
  const accountName = accountId ? await accountNameOf(accountId) : null;
  if (!accountId || accountName === null) return { accountId: null, firstName, accountName: null, admin };
  return { accountId, firstName, accountName, admin };
});

import "server-only";

import { cache } from "react";

import { isBillingOn } from "@/features/billing/mode";
import { hasOpeningSubscription } from "@/features/billing/stripe/subscription-store";
import { accountWithAdmin } from "@/features/extension/admin";
import { db } from "@/platform/db/db";

import { ADMIN_GRANT_MOVEMENT, PURCHASE_MOVEMENT, accountOpen } from "./rule";

async function hasMovement(accountId: string, type: string): Promise<boolean> {
  return (await db.creditMovement.count({ where: { accountId, type } })) > 0;
}

export async function accountHasPaid(accountId: string): Promise<boolean> {
  return hasMovement(accountId, PURCHASE_MOVEMENT);
}

async function accountHasAdminGrant(accountId: string): Promise<boolean> {
  return hasMovement(accountId, ADMIN_GRANT_MOVEMENT);
}

async function accountHasAdmin(accountId: string): Promise<boolean> {
  const users = await db.user.findMany({ where: { accountId }, select: { email: true } });
  return accountWithAdmin(users.map((user) => user.email));
}

export async function firstScreenPath(accountId: string): Promise<"/app" | "/setup/business"> {
  const profiles = await db.googleProfile.count({ where: { accountId, active: true } });
  return profiles > 0 ? "/app" : "/setup/business";
}

export const accountLocked = cache(async (accountId: string): Promise<boolean> => {
  if (!isBillingOn()) return false;
  const [bought, subscribed, granted, admin] = await Promise.all([accountHasPaid(accountId), hasOpeningSubscription(db, accountId), accountHasAdminGrant(accountId), accountHasAdmin(accountId)]);
  return !accountOpen({ billing: true, paid: bought || subscribed, granted, admin });
});

import "server-only";

import { alertEmailPrice } from "@/features/alerts/email-charge";
import { readAccountPreferences } from "@/features/alerts/service";
import { isBillingOn } from "@/features/billing/mode";
import { hasCancellablePlan } from "@/features/billing/stripe/cancel-plans";
import { readCreditUsage } from "@/features/credit-history/store";
import type { CreditUsage } from "@/features/credit-history/usage";
import { can } from "@/features/team/roles";
import { profilesFilter, type Scope } from "@/features/team/scope";
import { db } from "@/platform/db/db";
import { emailReady } from "@/platform/email";

export type AlertEmailRoute = "own" | "listed" | "off" | "serverOff";
export type GoogleLink = { state: "connected"; email: string | null; name: string } | { state: "expired" } | { state: "none" };
export type AccountCredits = { balance: number; usage: CreditUsage };

export type AccountOverview = {
  billing: boolean;
  profiles: number;
  team: { people: number; invites: number } | null;
  google: GoogleLink | null;
  credits: AccountCredits | null;
  alertEmails: AlertEmailRoute;
  alertEmailPrice: number;
  plan: boolean;
};

async function readTeamCount(accountId: string, now: Date) {
  const [people, invites] = await Promise.all([
    db.user.count({ where: { accountId } }),
    db.teamInvite.count({ where: { accountId, acceptedAt: null, expiresAt: { gt: now } } }),
  ]);
  return { people, invites };
}

async function readGoogleLink(accountId: string): Promise<GoogleLink> {
  const row = await db.connectedAccount.findUnique({
    where: { accountId_network: { accountId, network: "GOOGLE_BUSINESS" } },
    select: { validatedAt: true, googleEmail: true, displayName: true },
  });
  if (!row) return { state: "none" };
  return row.validatedAt ? { state: "connected", email: row.googleEmail, name: row.displayName } : { state: "expired" };
}

async function readCredits(accountId: string, now: Date): Promise<AccountCredits> {
  const [row, usage] = await Promise.all([db.creditBalance.findUnique({ where: { accountId }, select: { balance: true } }), readCreditUsage(accountId, now)]);
  return { balance: row?.balance ?? 0, usage };
}

async function readAlertEmails(accountId: string): Promise<AlertEmailRoute> {
  const [preferences, ready] = await Promise.all([readAccountPreferences(accountId), emailReady().catch(() => false)]);
  if (!ready) return "serverOff";
  if (!preferences.email.enabled) return "off";
  return preferences.email.to.length > 0 ? "listed" : "own";
}

export async function readAccountOverview(scope: Scope, now: Date = new Date()): Promise<AccountOverview> {
  const { accountId, papel: role } = scope;
  const billing = isBillingOn();
  const manages = can(role, "gerirConta");
  const [profiles, team, google, credits, alertEmails, plan] = await Promise.all([
    db.googleProfile.count({ where: { accountId, active: true, ...(await profilesFilter()) } }),
    can(role, "gerirEquipe") ? readTeamCount(accountId, now) : null,
    manages ? readGoogleLink(accountId) : null,
    billing && manages ? readCredits(accountId, now) : null,
    readAlertEmails(accountId),
    hasCancellablePlan(db, accountId),
  ]);
  return { billing, profiles, team, google, credits, alertEmails, alertEmailPrice: alertEmailPrice(), plan };
}

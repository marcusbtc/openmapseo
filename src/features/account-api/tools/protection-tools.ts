import "server-only";

import { z } from "zod";

import { listPrice, regularPrice } from "@/features/gbp/prices";
import { AUTO_RESTORE_DAILY_CAP, CHANGE_SOURCES, CHANGE_STATUSES, PERIOD_DAYS } from "@/features/profile-protection/model";
import { disableProtection, enableProtection, keepChange, restoreChange, type EnableResult } from "@/features/profile-protection/service";
import { checkProtectionNow } from "@/features/profile-protection/checks";
import { listChanges, protectionOverview, type ChangeView } from "@/features/profile-protection/overview";
import { can, sees } from "@/features/team/roles";
import { PROTECTED_FIELDS, displayLines } from "@/platform/google-business/location-fields";
import { prisma } from "@/platform/db/prisma";

import { defineAction, type AccountAction, type AccountContext } from "@/features/account-api/action";
import { PRICE_NOTE } from "@/features/account-api/price-text";
import { AccountApiError } from "@/features/account-api/failures";
import { keyOwner, requireKeyWriter } from "@/features/account-api/owner";
import { accountProfile, idempotencyKey, isoDate, profileId as profileIdField } from "@/features/account-api/shared";

const BASE = regularPrice("monitorMes");
const AUTO = regularPrice("protecaoMes");

const PRICES = `Costs ${BASE} credits a month per profile, or ${AUTO} credits a month with auto_restore, charged when protection is turned on and every ${PERIOD_DAYS} days while it stays on. ${PRICE_NOTE}`;

const GOOGLE_ERRORS: Record<string, AccountApiError> = {
  token: new AccountApiError(409, "google_connection_dropped", "The Google connection stopped working. Renew it in the app under Connections."),
  permissao: new AccountApiError(403, "google_forbidden", "Google says this login may not edit this profile."),
  api_desligada: new AccountApiError(503, "google_api_off", "The Business Profile API is off for this Google project."),
  limite: new AccountApiError(429, "google_rate_limited", "Google's request limit was reached. Try again later."),
  nao_encontrado: new AccountApiError(404, "google_not_found", "Google did not find this profile."),
  indisponivel: new AccountApiError(502, "google_unavailable", "Google did not answer. Try again."),
};

function googleFailure(code: string, detail: string | null): never {
  if (code === "recusado") throw new AccountApiError(422, "google_refused", detail ? `Google refused the change: ${detail}` : "Google refused the change.");
  throw GOOGLE_ERRORS[code] ?? GOOGLE_ERRORS.indisponivel!;
}

function enableFailure(r: Extract<EnableResult, { ok: false }>): never {
  if (r.code === "no_profile") throw new AccountApiError(404, "no_profile", "profile_id is not a profile that this account's Google connection manages. list_protection has the ids.");
  if (r.code === "no_google") throw new AccountApiError(503, "google_not_connected", "Google Business Profile is not connected to this account. Connect it in the app under Connections.");
  if (r.code === "balance") throw new AccountApiError(402, "insufficient_credits", `Not enough credits: protection needs ${"needed" in r ? r.needed : "more"} credits and the balance is ${"balance" in r ? r.balance : 0}.`);
  googleFailure(r.code, "detail" in r ? r.detail : null);
}

async function requireManager(context: AccountContext, profileId: string): Promise<void> {
  const owner = await keyOwner(context);
  if (!context.key.createdById) return;
  if (!owner || !can(owner.role, "gerirConta")) throw new AccountApiError(403, "manager_only", "Only an account owner or manager may turn profile protection on or off. Use a key that an owner or manager created in the app.");
  if (!sees(owner.profiles, profileId)) throw new AccountApiError(403, "forbidden", "The person who created this key may not see this profile.");
}

async function visibleProfiles(context: AccountContext): Promise<string[] | null> {
  return (await keyOwner(context))?.profiles ?? null;
}

const requiredProfile = z.string().min(1).max(64).describe("Profile id from list_protection or list_profiles. Only profiles that the account's Google connection manages can be protected.");

const protectionView = z.object({
  profileId: z.string(),
  name: z.string(),
  city: z.string().nullable(),
  status: z.enum(["on", "off", "paused", "none"]).describe("on: watched every hour. paused: the monthly charge failed for lack of balance. off: turned off. none: never turned on."),
  pausedForBalance: z.boolean(),
  autoRestore: z.boolean().describe(`true: each difference is restored in the next hourly check, up to ${AUTO_RESTORE_DAILY_CAP} a day per profile, with an alert each time.`),
  lastCheckAt: isoDate.nullable(),
  lastCheckError: z.string().nullable().describe("Error code of the last check, null when it worked."),
  openChanges: z.number().describe("Differences from the approved version that wait for keep_profile_change or restore_profile_change."),
  creditsPerMonth: z.number().describe("What the next monthly charge costs for this profile."),
  paidThrough: isoDate.nullable().describe("End of the period already paid."),
  approvedAt: isoDate.nullable().describe("When the approved version was last saved."),
});

const RESOLVER_NAMES = ["owner", "auto", "api"] as const;

const changeView = z.object({
  id: z.string().describe("Pass it as change_id."),
  profileId: z.string(),
  field: z.enum(PROTECTED_FIELDS),
  source: z.enum(CHANGE_SOURCES).describe("google: Google suggested the edit and waits for the owner's review. manager: someone with access to the profile, or another tool, edited it."),
  status: z.enum(CHANGE_STATUSES).describe("open and failed wait for a decision. restoring and keeping are in progress. restored, kept and cleared are done; cleared means the profile went back to the approved version by itself."),
  approved: z.array(z.string()).describe("The approved value, as text lines."),
  current: z.array(z.string()).describe("The value found on Google, as text lines."),
  attempts: z.number().describe("Restore attempts so far."),
  error: z.object({ code: z.string(), text: z.string().nullable().describe("Google's own message, when it sent one.") }).nullable(),
  detectedAt: isoDate,
  resolvedAt: isoDate.nullable(),
  resolvedBy: z.enum(RESOLVER_NAMES).nullable(),
});

const RESOLVERS = RESOLVER_NAMES;
type Resolver = (typeof RESOLVERS)[number];
const resolverOf = (v: string | null): Resolver | null => ((RESOLVERS as readonly (string | null)[]).includes(v) ? (v as Resolver) : null);

function changeOut(c: ChangeView) {
  return {
    id: c.id,
    profileId: c.profileId,
    field: c.field,
    source: c.source,
    status: c.status,
    approved: displayLines(c.field, c.before),
    current: displayLines(c.field, c.after),
    attempts: c.attempts,
    error: c.errorCode ? { code: c.errorCode, text: c.errorText } : null,
    detectedAt: c.detectedAt.toISOString(),
    resolvedAt: c.resolvedAt?.toISOString() ?? null,
    resolvedBy: resolverOf(c.resolvedBy),
  };
}

async function protectionOf(accountId: string, profileId: string) {
  const overview = await protectionOverview(accountId, [profileId]);
  const p = overview.profiles[0];
  if (!p) throw new AccountApiError(404, "no_profile", "profile_id is not a profile that this account's Google connection manages. list_protection has the ids.");
  return {
    profileId: p.profileId,
    name: p.name,
    city: p.city,
    status: p.status,
    pausedForBalance: p.status === "paused" && p.pauseReason === "balance",
    autoRestore: p.autoRestore,
    lastCheckAt: p.checkedAt?.toISOString() ?? null,
    lastCheckError: p.checkError,
    openChanges: p.openChanges,
    creditsPerMonth: p.monthlyCredits,
    paidThrough: p.paidThrough?.toISOString() ?? null,
    approvedAt: p.approvedAt?.toISOString() ?? null,
  };
}

const listProtection = defineAction({
  name: "list_protection",
  description: `Profile protection of every profile the account's Google connection manages: status, automatic restore, last hourly check, open differences and credits a month. The monthly price is ${BASE} credits per profile, or ${AUTO} with automatic restore. ${PRICE_NOTE} The prices field of the answer has the price in force.`,
  scope: "read",
  method: "GET",
  path: "/protection",
  input: z.object({}),
  output: z.object({
    connected: z.boolean().describe("false when Google Business Profile is not connected; nothing can be protected then."),
    prices: z.object({ perMonth: z.number(), perMonthWithAutoRestore: z.number(), periodDays: z.number(), autoRestoresPerDay: z.number() }),
    profiles: z.array(protectionView),
  }),
  async run(context) {
    const visible = await visibleProfiles(context);
    const overview = await protectionOverview(context.accountId, visible);
    const profiles = await Promise.all(overview.profiles.map((p) => protectionOf(context.accountId, p.profileId)));
    return { connected: overview.connected, prices: { perMonth: listPrice("monitorMes"), perMonthWithAutoRestore: listPrice("protecaoMes"), periodDays: PERIOD_DAYS, autoRestoresPerDay: AUTO_RESTORE_DAILY_CAP }, profiles };
  },
});

const enableProtectionAction = defineAction({
  name: "enable_protection",
  description: `Turn profile protection on for a profile: saves the profile as it is now on Google as the approved version and checks it every hour. ${PRICES} Calling it on a protected profile only changes auto_restore; turning auto_restore on mid-period charges the difference.`,
  scope: "run",
  method: "POST",
  path: "/protection/enable",
  idempotency: "replay",
  input: z.object({
    idempotency_key: idempotencyKey,
    profile_id: requiredProfile,
    auto_restore: z.boolean().default(false).describe(`Restore each difference automatically in the next hourly check, up to ${AUTO_RESTORE_DAILY_CAP} a day.`),
  }),
  output: z.object({ charged: z.number().describe("Credits charged by this call. 0 when the period was already paid."), protection: protectionView }),
  async run(context, args) {
    const profileId = String(args.profile_id);
    await requireManager(context, profileId);
    const r = await enableProtection(context.accountId, profileId, { autoRestore: args.auto_restore === true });
    if (!r.ok) enableFailure(r);
    return { charged: r.charged, protection: await protectionOf(context.accountId, profileId) };
  },
});

const disableProtectionAction = defineAction({
  name: "disable_protection",
  description: "Turn profile protection off for a profile. Checks stop at once. The days already paid are not refunded; turning it on again before paidThrough costs nothing.",
  scope: "write",
  method: "POST",
  path: "/protection/disable",
  input: z.object({ profile_id: requiredProfile }),
  output: z.object({ protection: protectionView }),
  async run(context, args) {
    const profileId = String(args.profile_id);
    await requireManager(context, profileId);
    const r = await disableProtection(context.accountId, profileId);
    if (!r.ok) throw new AccountApiError(404, "no_profile", "Protection was never turned on for this profile.");
    return { protection: await protectionOf(context.accountId, profileId) };
  },
});

const listProfileChanges = defineAction({
  name: "list_profile_changes",
  description: "Differences found between protected profiles and their approved versions, field by field, with who made them when Google tells (google or manager). Open ones wait for keep_profile_change or restore_profile_change. Protected profiles are checked every hour.",
  scope: "read",
  method: "GET",
  path: "/protection/changes",
  input: z.object({
    profile_id: profileIdField.describe("Only changes of this profile. Omit for every profile."),
    status: z.enum(["open", "all"]).default("open").describe("open: only differences that wait for a decision. all: also the last ones kept, restored or cleared."),
  }),
  output: z.object({ changes: z.array(changeView) }),
  async run(context, args) {
    const visible = await visibleProfiles(context);
    const profileId = typeof args.profile_id === "string" ? args.profile_id : undefined;
    if (profileId) await accountProfile(context.accountId, profileId);
    if (profileId && !sees(visible, profileId)) throw new AccountApiError(403, "forbidden", "The person who created this key may not see this profile.");
    const changes = await listChanges(context.accountId, { profileId, open: args.status !== "all", visible });
    return { changes: changes.map(changeOut) };
  },
});

async function writableChange(context: AccountContext, changeId: string): Promise<void> {
  const change = await prisma.profileChange.findFirst({ where: { id: changeId, accountId: context.accountId }, select: { profileId: true } });
  if (!change) throw new AccountApiError(404, "not_found", "change_id is not a change of this account. list_profile_changes has the ids.");
  await requireKeyWriter(context, change.profileId);
}

function actFailure(r: { ok: false; code: string; detail?: string | null }): never {
  if (r.code === "not_found") throw new AccountApiError(404, "not_found", "change_id is not a change of this account. list_profile_changes has the ids.");
  if (r.code === "busy") throw new AccountApiError(409, "in_progress", "This change is being kept or restored right now. List it again in a moment.");
  if (r.code === "off") throw new AccountApiError(409, "not_protected", "Protection is off for this profile.");
  googleFailure(r.code, r.detail ?? null);
}

const changeId = z.string().min(1).max(64).describe("Change id from list_profile_changes.");

const keepProfileChange = defineAction({
  name: "keep_profile_change",
  description: "Keep a change found by profile protection: its value becomes the approved version. For a change suggested by Google this also accepts Google's version on the profile. Safe to call twice; the second call answers the same status.",
  scope: "write",
  method: "POST",
  path: "/protection/changes/{change_id}/keep",
  input: z.object({ change_id: changeId }),
  output: z.object({ status: z.enum(CHANGE_STATUSES), googleUpdated: z.boolean().describe("true when Google was written to accept its own suggestion.") }),
  async run(context, args) {
    await writableChange(context, String(args.change_id));
    const r = await keepChange(context.accountId, String(args.change_id), "api");
    if (!r.ok) actFailure(r);
    return { status: r.status, googleUpdated: r.patched };
  },
});

const restoreProfileChange = defineAction({
  name: "restore_profile_change",
  description: "Restore a change found by profile protection: writes the approved value back to the profile on Google, or rejects Google's suggestion. Reads the profile first and writes only if it still differs, so a second call never writes twice. Google's error is returned when it refuses.",
  scope: "write",
  method: "POST",
  path: "/protection/changes/{change_id}/restore",
  input: z.object({ change_id: changeId }),
  output: z.object({ status: z.enum(CHANGE_STATUSES), googleUpdated: z.boolean().describe("false when the profile already matched the approved version, so nothing was written.") }),
  async run(context, args) {
    await writableChange(context, String(args.change_id));
    const r = await restoreChange(context.accountId, String(args.change_id), "api");
    if (!r.ok) actFailure(r);
    return { status: r.status, googleUpdated: r.patched };
  },
});

async function requireCheckManager(context: AccountContext): Promise<string[] | null> {
  if (!context.key.createdById) return null;
  const owner = await keyOwner(context);
  if (!owner || !can(owner.role, "gerirConta")) throw new AccountApiError(403, "manager_only", "Only an account owner or manager may check profile protection now. Use a key that an owner or manager created in the app.");
  return owner.profiles;
}

const CHECK_REFUSALS: Record<string, AccountApiError> = {
  off: new AccountApiError(409, "protection_off", "Protection is not on for this profile. enable_protection turns it on."),
  no_profile: new AccountApiError(404, "no_profile", "Protection was never turned on for this profile. list_protection has the ids."),
  wait: new AccountApiError(429, "too_soon", "This profile was checked less than a minute ago. Try again shortly.", 60),
};

const checkProtectionAction = defineAction({
  name: "check_protection",
  description: `Check protected profiles against Google now instead of waiting for the hourly check, as Check now in the app. Send profile_id for one profile, or leave it out for every protected profile the key can see. Differences found wait in list_profile_changes, or are restored when auto_restore is on. Free, except that a profile whose paid ${PERIOD_DAYS}-day period ended renews at its monthly price, as in the hourly check. Once a minute per profile.`,
  scope: "write",
  method: "POST",
  path: "/protection/check",
  input: z.object({ profile_id: profileIdField.describe("Only this profile. Omit to check every protected profile.") }),
  output: z.object({
    checked: z.number().describe("Profiles read from Google."),
    changes: z.number().describe("New differences found."),
    creditsCharged: z.number().describe("Monthly renewals charged by this check."),
    errors: z.array(z.object({ profileId: z.string(), code: z.string() })).describe("Profiles that could not be checked, with the reason code."),
  }),
  async run(context, args) {
    const visible = await requireCheckManager(context);
    const one = typeof args.profile_id === "string" ? args.profile_id : null;
    if (one && !sees(visible, one)) throw new AccountApiError(403, "forbidden", "The person who created this key may not see this profile.");
    const ids = one ? [one] : (await prisma.profileProtection.findMany({ where: { accountId: context.accountId, status: "on" }, select: { profileId: true } })).map((row) => row.profileId).filter((id) => sees(visible, id));
    const total = { checked: 0, changes: 0, creditsCharged: 0, errors: [] as Array<{ profileId: string; code: string }> };
    for (const profileId of ids) {
      const r = await checkProtectionNow(context.accountId, profileId);
      if (!r.ok) {
        if (one) throw CHECK_REFUSALS[r.code]!;
        total.errors.push({ profileId, code: r.code });
        continue;
      }
      total.creditsCharged += r.summary.charged;
      if (r.summary.error) {
        total.errors.push({ profileId, code: r.summary.error });
        continue;
      }
      total.checked += 1;
      total.changes += r.summary.changes;
    }
    return total;
  },
});

export const PROTECTION_ACTIONS: AccountAction[] = [listProtection, enableProtectionAction, disableProtectionAction, checkProtectionAction, listProfileChanges, keepProfileChange, restoreProfileChange];

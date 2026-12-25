import "server-only";

import { quote } from "@/features/gbp/prices";
import { db } from "@/platform/db/db";
import type { FieldValues, ProtectedField } from "@/platform/google-business/location-fields";

import { isInterrupted } from "./interrupted";
import { googleReady, managedProfile, managedProfiles, type ManagedProfile } from "./managed-profiles";
import { isField, OPEN_CHANGE, priceItemFor, readApproved, readJson, WORKING_CHANGE, type ChangeSource, type ChangeStatus, type ProtectionStatus } from "./model";

export type ProtectionSummary = {
  profileId: string;
  name: string;
  city: string | null;
  status: ProtectionStatus | "none";
  pauseReason: string | null;
  autoRestore: boolean;
  checkedAt: Date | null;
  checkError: string | null;
  openChanges: number;
  monthlyCredits: number;
  paidThrough: Date | null;
  approvedAt: Date | null;
};

export type ProtectionOverview = { connected: boolean; profiles: ProtectionSummary[] };

export async function protectionOverview(accountId: string, visible: readonly string[] | null = null): Promise<ProtectionOverview> {
  const [connected, profiles] = await Promise.all([googleReady(accountId), managedProfiles(accountId)]);
  const shown = visible ? profiles.filter((p) => visible.includes(p.id)) : profiles;
  const ids = shown.map((p) => p.id);
  const [rows, open] = await Promise.all([
    db.profileProtection.findMany({ where: { accountId, profileId: { in: ids } } }),
    db.profileChange.groupBy({ by: ["profileId"], where: { accountId, profileId: { in: ids }, status: { in: [...OPEN_CHANGE, ...WORKING_CHANGE] }, protection: { status: { not: "off" } } }, _count: { _all: true } }),
  ]);
  const byProfile = new Map(rows.map((r) => [r.profileId, r]));
  const openBy = new Map(open.map((o) => [o.profileId, o._count._all]));
  return {
    connected,
    profiles: shown.map((p) => {
      const r = byProfile.get(p.id);
      const status = (r?.status ?? "none") as ProtectionStatus | "none";
      return {
        profileId: p.id,
        name: p.name,
        city: p.city,
        status,
        pauseReason: r?.pauseReason ?? null,
        autoRestore: r?.autoRestore ?? false,
        checkedAt: r?.checkedAt ?? null,
        checkError: r?.checkError ?? null,
        openChanges: status === "off" || status === "none" ? 0 : (openBy.get(p.id) ?? 0),
        monthlyCredits: quote(priceItemFor(r?.autoRestore ?? false)),
        paidThrough: r?.paidThrough ?? null,
        approvedAt: r?.approvedAt ?? null,
      };
    }),
  };
}

export type ChangeView = {
  id: string;
  profileId: string;
  field: ProtectedField;
  source: ChangeSource;
  before: unknown;
  after: unknown;
  status: ChangeStatus;
  attempts: number;
  errorCode: string | null;
  errorText: string | null;
  resolvedBy: string | null;
  detectedAt: Date;
  resolvedAt: Date | null;
};

function changeView(c: { id: string; profileId: string; field: string; source: string; beforeJson: string; afterJson: string; status: string; attempts: number; errorCode: string | null; errorText: string | null; resolvedBy: string | null; detectedAt: Date; resolvedAt: Date | null; updatedAt: Date }): ChangeView | null {
  if (!isField(c.field)) return null;
  const interrupted = isInterrupted(c, new Date());
  return {
    id: c.id,
    profileId: c.profileId,
    field: c.field,
    source: c.source === "google" ? "google" : "manager",
    before: readJson(c.beforeJson),
    after: readJson(c.afterJson),
    status: interrupted ? "failed" : (c.status as ChangeStatus),
    attempts: c.attempts,
    errorCode: interrupted ? "interrupted" : c.errorCode,
    errorText: interrupted ? null : c.errorText,
    resolvedBy: c.resolvedBy,
    detectedAt: c.detectedAt,
    resolvedAt: c.resolvedAt,
  };
}

export async function listChanges(accountId: string, filter: { profileId?: string; open?: boolean; limit?: number; visible?: readonly string[] | null }): Promise<ChangeView[]> {
  const profileFilter = filter.profileId ? { profileId: filter.profileId } : filter.visible ? { profileId: { in: [...filter.visible] } } : {};
  const rows = await db.profileChange.findMany({
    where: { accountId, ...profileFilter, ...(filter.open ? { status: { in: [...OPEN_CHANGE, ...WORKING_CHANGE] }, protection: { status: { not: "off" } } } : {}) },
    orderBy: { detectedAt: "desc" },
    take: filter.limit ?? 50,
  });
  return rows.map(changeView).filter((c): c is ChangeView => c !== null);
}

export type ProtectionDetail = { profile: ManagedProfile; summary: ProtectionSummary; approved: FieldValues; open: ChangeView[]; history: ChangeView[]; balance: number };

export async function protectionDetail(accountId: string, profileId: string): Promise<ProtectionDetail | null> {
  const profile = await managedProfile(accountId, profileId);
  if (!profile) return null;
  const [overview, row, open, history, balance] = await Promise.all([
    protectionOverview(accountId, [profileId]),
    db.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } } }),
    listChanges(accountId, { profileId, open: true }),
    db.profileChange.findMany({ where: { accountId, profileId, status: { in: ["restored", "kept", "cleared"] } }, orderBy: { updatedAt: "desc" }, take: 20 }),
    db.creditBalance.findUnique({ where: { accountId }, select: { balance: true } }),
  ]);
  const summary = overview.profiles[0];
  if (!summary) return null;
  return {
    profile,
    summary,
    approved: row ? readApproved(row.approvedJson) : {},
    open: summary.status === "off" ? [] : open,
    history: history.map(changeView).filter((c): c is ChangeView => c !== null),
    balance: balance?.balance ?? 0,
  };
}

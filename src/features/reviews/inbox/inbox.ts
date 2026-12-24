import { can, type TeamRole } from "@/features/team/roles";

import { autoProgress, type AutoProgress, type AutoRecord } from "../auto-reply/auto-reply-model";

export const INBOX_STATES = ["none", "drafting", "awaiting", "approved", "publishing", "published", "failed"] as const;
export type InboxState = (typeof INBOX_STATES)[number];

export const INBOX_PAGE = 25;
export const QUEUE_STATES: readonly InboxState[] = ["awaiting", "approved", "failed", "publishing"];

export type InboxProfile = { id: string; name: string; location: string };

export type InboxFilter = {
  profileId: string | null;
  stars: number[] | null;
  replied: boolean | null;
  states: InboxState[] | null;
  since: Date | null;
  until: Date | null;
};

export const EMPTY_FILTER: InboxFilter = { profileId: null, stars: null, replied: null, states: null, since: null, until: null };

export type InboxRecord = AutoRecord & {
  reviewName: string;
  location: string;
  author: string;
  stars: number;
  text: string;
  reviewedAt: Date;
  googleReply: string | null;
  state: string;
  draft: string | null;
  draftCredits: number;
  errorCode: string | null;
  errorText: string | null;
  publishedAt: Date | null;
};

export type InboxRow = {
  id: string;
  profileId: string | null;
  profileName: string;
  location: string;
  author: string;
  stars: number;
  text: string;
  reviewedAt: string;
  googleReply: string | null;
  state: InboxState;
  draft: string | null;
  draftCredits: number;
  error: { code: string; text: string | null } | null;
  publishedAt: string | null;
  auto: AutoProgress;
};

export function isInboxState(value: unknown): value is InboxState {
  return typeof value === "string" && (INBOX_STATES as readonly string[]).includes(value);
}

export function visibleProfiles(profiles: readonly InboxProfile[], allowed: readonly string[] | null): InboxProfile[] {
  if (!allowed) return profiles.slice();
  const set = new Set(allowed);
  return profiles.filter((profile) => set.has(profile.id));
}

export function profileInInbox(business: { id: string; name: string; googleLocation: string | null }): InboxProfile[] {
  return business.googleLocation ? [{ id: business.id, name: business.name, location: business.googleLocation }] : [];
}

export function locationsOf(profiles: readonly InboxProfile[], filter: Pick<InboxFilter, "profileId">): string[] {
  const chosen = filter.profileId ? profiles.filter((profile) => profile.id === filter.profileId) : profiles;
  return [...new Set(chosen.map((profile) => profile.location))];
}

export function inboxWhere(accountId: string, locations: readonly string[], filter: InboxFilter) {
  const and: Array<Record<string, unknown>> = [];
  if (filter.replied === true) and.push({ OR: [{ googleReply: { not: null } }, { state: "published" }] });
  if (filter.replied === false) and.push({ googleReply: null, state: { not: "published" } });
  return {
    accountId,
    location: { in: [...locations] },
    ...(filter.stars?.length ? { stars: { in: [...filter.stars] } } : {}),
    ...(filter.states?.length ? { state: { in: [...filter.states] } } : {}),
    ...(filter.since || filter.until ? { reviewedAt: { ...(filter.since ? { gte: filter.since } : {}), ...(filter.until ? { lt: filter.until } : {}) } } : {}),
    ...(and.length ? { AND: and } : {}),
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function dayStart(value: unknown): Date | null {
  if (typeof value !== "string" || !DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export function dayAfter(value: unknown): Date | null {
  const start = dayStart(value);
  return start ? new Date(start.getTime() + 24 * 60 * 60 * 1000) : null;
}

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function starsOf(value: string | undefined): number[] | null {
  if (!value) return null;
  const stars = [...new Set([...value].map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 5))].sort();
  return stars.length ? stars : null;
}

export type InboxSearch = Record<string, string | string[] | undefined>;

export function filterFromSearch(sp: InboxSearch): InboxFilter {
  const replied = one(sp.r);
  const state = one(sp.s);
  return {
    profileId: one(sp.p)?.slice(0, 64) || null,
    stars: starsOf(one(sp.e)),
    replied: replied === "yes" ? true : replied === "no" ? false : null,
    states: isInboxState(state) ? [state] : null,
    since: dayStart(one(sp.from)),
    until: dayAfter(one(sp.to)),
  };
}

export function pageOf(sp: InboxSearch): number {
  const n = Number(one(sp.page));
  return Number.isInteger(n) && n > 1 && n < 10_000 ? n : 1;
}

export function inboxRow(record: InboxRecord, profiles: readonly InboxProfile[]): InboxRow {
  const profile = profiles.find((item) => item.location === record.location);
  return {
    id: record.reviewName,
    profileId: profile?.id ?? null,
    profileName: profile?.name ?? record.location,
    location: record.location,
    author: record.author,
    stars: record.stars,
    text: record.text,
    reviewedAt: record.reviewedAt.toISOString(),
    googleReply: record.googleReply,
    state: isInboxState(record.state) ? record.state : "none",
    draft: record.draft,
    draftCredits: record.draftCredits,
    error: record.errorCode ? { code: record.errorCode, text: record.errorText } : null,
    publishedAt: record.publishedAt?.toISOString() ?? null,
    auto: autoProgress(record),
  };
}

export function canDraft(row: Pick<InboxRow, "state" | "googleReply">): boolean {
  return row.state === "none" && row.googleReply === null;
}

export function mayReply(teamRole: TeamRole, sessionRole: string | null | undefined): boolean {
  return can(teamRole, "escrever") && (sessionRole === "CLIENT_ADMIN" || sessionRole === "SUPER_ADMIN");
}

import "server-only";

import { withConnection } from "@/platform/google-connection/connection";
import { isOAuthEnabled } from "@/platform/google-connection/oauth";
import { ConnectionError, isTokenFailure } from "@/platform/google-connection/types";
import { db } from "@/platform/db/db";
import type { GoogleErrorCode } from "@/platform/google-business/local-posts-api";
import { performanceClient, PerformanceError, type InsightsPeriod } from "@/platform/google-business/performance-api";

import { readStoredInsights, refreshLocation, type StoredInsights } from "./history-store";
import { namesOtherBusiness } from "./other-businesses";

const NETWORK = "GOOGLE_BUSINESS" as const;

type Business = { id: string; name: string; googleLocation: string | null };

export type StoredInsightsState =
  | { state: "disconnected"; oauth: boolean }
  | { state: "unlinked"; business: string }
  | { state: "dropped"; oauth: boolean; business: string }
  | { state: "unread"; business: string }
  | { state: "ready"; oauth: boolean; business: string; connected: boolean; insights: StoredInsights };

export async function otherBusinessesOf(accountId: string, business: Business): Promise<(term: string) => boolean> {
  const [profiles, locations] = await Promise.all([
    db.googleProfile.findMany({ where: { accountId }, select: { id: true, name: true, category: true, city: true } }),
    db.googleLocation.findMany({ where: { accountId }, select: { googleAccount: true, location: true, title: true, category: true, city: true } }),
  ]);
  const own = profiles.find((profile) => profile.id === business.id) ?? { name: business.name, category: null, city: null };
  const listed = locations.filter((item) => `${item.googleAccount}/${item.location}` !== business.googleLocation).map((item) => ({ name: item.title, category: item.category, city: item.city }));
  return namesOtherBusiness(own, [...profiles.filter((profile) => profile.id !== business.id), ...listed]);
}

export async function storedInsightsState(accountId: string, business: Business | null, days: InsightsPeriod): Promise<StoredInsightsState> {
  const oauth = isOAuthEnabled("google-empresa");
  const connection = await db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { validatedAt: true } });
  if (!connection) return { state: "disconnected", oauth };
  if (!business?.googleLocation) return { state: "unlinked", business: business?.name ?? "" };
  const insights = await readStoredInsights(accountId, business.googleLocation, days, await otherBusinessesOf(accountId, business));
  if (insights) return { state: "ready", oauth, business: business.name, connected: connection.validatedAt !== null, insights };
  return connection.validatedAt ? { state: "unread", business: business.name } : { state: "dropped", oauth, business: business.name };
}

const dropped = (error: unknown) => isTokenFailure(error) || (error instanceof PerformanceError && error.code === "token");

export async function refreshInsights(accountId: string, location: string): Promise<GoogleErrorCode | null> {
  try {
    await withConnection(accountId, NETWORK, (connection) => refreshLocation(accountId, location, performanceClient({ token: connection.token, local: location })), dropped);
    return null;
  } catch (error) {
    if (dropped(error) || (error instanceof ConnectionError && error.failure === "expiredToken")) return "token";
    if (error instanceof PerformanceError) return error.code;
    console.warn("[insights] refresh", error instanceof Error ? error.message : error);
    return "indisponivel";
  }
}

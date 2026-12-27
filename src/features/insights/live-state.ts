import "server-only";

import { prisma } from "@/platform/db/prisma";
import { withConnection } from "@/platform/google-connection/connection";
import { isOAuthEnabled } from "@/platform/google-connection/oauth";
import { ConnectionError, isTokenFailure } from "@/platform/google-connection/types";

import { readInsightsWithHistory, type InsightsWithHistory } from "@/features/insights/history-store";

import { performanceClient, PerformanceError, type InsightsPeriod } from "@/platform/google-business/performance-api";
import type { GoogleErrorCode } from "@/platform/google-business/local-posts-api";

const NETWORK = "GOOGLE_BUSINESS" as const;

export type InsightsState =
  | { type: "desconectado"; oauth: boolean }
  | { type: "sem_vinculo"; oauth: boolean; local: string }
  | { type: "caiu"; oauth: boolean; local: string }
  | { type: "conectado"; local: string; insights: InsightsWithHistory }
  | { type: "erro"; oauth: boolean; local: string; code: GoogleErrorCode };

const dropped = (e: unknown) => isTokenFailure(e) || (e instanceof PerformanceError && e.code === "token");

export type InsightsBusiness = { name: string; googleLocation: string | null };

export async function insightsState(accountId: string, business: InsightsBusiness | null, days: InsightsPeriod): Promise<InsightsState> {
  const oauth = isOAuthEnabled("google-empresa");
  const l = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { validatedAt: true } });
  if (!l) return { type: "desconectado", oauth };
  const local = business?.name ?? "";
  const location = business?.googleLocation;
  if (!location) return { type: "sem_vinculo", oauth, local };
  if (!l.validatedAt) return { type: "caiu", oauth, local };
  try {
    const insights = await withConnection(accountId, NETWORK, (con) => readInsightsWithHistory(accountId, location, performanceClient({ token: con.token, local: location }), days), dropped);
    return { type: "conectado", local, insights };
  } catch (e) {
    if (dropped(e) || (e instanceof ConnectionError && e.failure === "expiredToken")) return { type: "caiu", oauth, local };
    return { type: "erro", oauth, local, code: e instanceof PerformanceError ? e.code : "indisponivel" };
  }
}

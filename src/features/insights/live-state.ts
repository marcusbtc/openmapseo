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
  | { tipo: "desconectado"; oauth: boolean }
  | { tipo: "sem_vinculo"; oauth: boolean; local: string }
  | { tipo: "caiu"; oauth: boolean; local: string }
  | { tipo: "conectado"; local: string; insights: InsightsWithHistory }
  | { tipo: "erro"; oauth: boolean; local: string; codigo: GoogleErrorCode };

const dropped = (e: unknown) => isTokenFailure(e) || (e instanceof PerformanceError && e.code === "token");

export type InsightsBusiness = { name: string; googleLocation: string | null };

export async function insightsState(accountId: string, business: InsightsBusiness | null, days: InsightsPeriod): Promise<InsightsState> {
  const oauth = isOAuthEnabled("google-empresa");
  const l = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { validatedAt: true } });
  if (!l) return { tipo: "desconectado", oauth };
  const local = business?.name ?? "";
  const location = business?.googleLocation;
  if (!location) return { tipo: "sem_vinculo", oauth, local };
  if (!l.validatedAt) return { tipo: "caiu", oauth, local };
  try {
    const insights = await withConnection(accountId, NETWORK, (con) => readInsightsWithHistory(accountId, location, performanceClient({ token: con.token, local: location }), days), dropped);
    return { tipo: "conectado", local, insights };
  } catch (e) {
    if (dropped(e) || (e instanceof ConnectionError && e.failure === "expiredToken")) return { tipo: "caiu", oauth, local };
    return { tipo: "erro", oauth, local, codigo: e instanceof PerformanceError ? e.code : "indisponivel" };
  }
}

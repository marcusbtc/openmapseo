import "server-only";

import { prisma } from "@/platform/db/prisma";
import { withConnection } from "@/features/connections/accounts";
import { isOAuthEnabled } from "@/features/connections/oauth";
import { ConnectionError, isTokenFailure } from "@/features/connections/types";

import { readInsightsWithHistory, type InsightsWithHistory } from "@/features/insights/history-store";

import { performanceClient, PerformanceError, type InsightsPeriod } from "./performance-api";
import type { GoogleErrorCode } from "./local-posts-api";

const NETWORK = "GOOGLE_BUSINESS" as const;

export type InsightsState =
  | { tipo: "desconectado"; oauth: boolean }
  | { tipo: "caiu"; oauth: boolean; local: string }
  | { tipo: "conectado"; local: string; insights: InsightsWithHistory }
  | { tipo: "erro"; oauth: boolean; local: string; codigo: GoogleErrorCode };

const dropped = (e: unknown) => isTokenFailure(e) || (e instanceof PerformanceError && e.code === "token");

export async function insightsState(accountId: string, days: InsightsPeriod): Promise<InsightsState> {
  const oauth = isOAuthEnabled("google-empresa");
  const l = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { displayName: true, validatedAt: true } });
  if (!l) return { tipo: "desconectado", oauth };
  if (!l.validatedAt) return { tipo: "caiu", oauth, local: l.displayName };
  try {
    const insights = await withConnection(accountId, NETWORK, (con) => readInsightsWithHistory(accountId, con.externalAccountId, performanceClient({ token: con.token, local: con.externalAccountId }), days), dropped);
    return { tipo: "conectado", local: l.displayName, insights };
  } catch (e) {
    if (dropped(e) || (e instanceof ConnectionError && e.failure === "expiredToken")) return { tipo: "caiu", oauth, local: l.displayName };
    return { tipo: "erro", oauth, local: l.displayName, codigo: e instanceof PerformanceError ? e.code : "indisponivel" };
  }
}

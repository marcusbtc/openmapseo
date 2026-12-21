"use server";

import { revalidatePath } from "next/cache";

import { primaryProfile } from "@/features/reports/profile";
import { currentScope } from "@/features/team/scope";
import { writerAccount } from "@/platform/auth/app-session";

import { crawlDetail, startCrawl, type CrawlStart } from "./store";

export type CrawlStartState = { ok: true; id: string } | { ok: false; code: Exclude<CrawlStart, { ok: true }>["code"] | "role" | "failed" };

export async function startCrawlAction(maxPages: number): Promise<CrawlStartState> {
  let accountId: string;
  try {
    ({ accountId } = await writerAccount());
  } catch {
    return { ok: false, code: "role" };
  }
  try {
    const profile = await primaryProfile(accountId);
    const started = await startCrawl(accountId, maxPages, profile?.id);
    if (!started.ok) return started;
    revalidatePath("/app/site-audit");
    return { ok: true, id: started.id };
  } catch (e) {
    console.error("[site-crawl]", e instanceof Error ? e.message : e);
    return { ok: false, code: "failed" };
  }
}

export async function crawlStatusAction(id: string): Promise<{ status: "running" | "done" | "failed"; pages: number } | null> {
  const scope = await currentScope();
  if (!scope) return null;
  const found = await crawlDetail(scope.accountId, String(id).slice(0, 64));
  return found ? { status: found.status, pages: found.pages } : null;
}

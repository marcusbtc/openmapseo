"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";
import { currentScope } from "@/features/team/scope";

import { crawlStatus, startCrawl, type CrawlStart } from "./store";

export type CrawlStartState = { ok: true; id: string } | { ok: false; code: Exclude<CrawlStart, { ok: true }>["code"] | "role" | "failed" };

export async function startCrawlAction(profileId: string, maxPages: number): Promise<CrawlStartState> {
  const owner = await businessForAction(profileId, "escrever").catch(() => null);
  if (!owner) return { ok: false, code: "role" };
  try {
    const started = await startCrawl(owner.accountId, maxPages, owner.business.id);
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
  return crawlStatus(scope.accountId, String(id).slice(0, 64), scope.profiles);
}

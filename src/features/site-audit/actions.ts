"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";
import { runLimitedAudit, type AuditFailure } from "@/features/site-audit/run";
import { CRAWL_DEFAULT_PAGES } from "@/features/site-crawl/crawl";
import { startCrawl, type CrawlStart } from "@/features/site-crawl/store";

export type UnreadPages = Exclude<CrawlStart, { ok: true }>["code"] | "failed";

export type RunState = { ok: boolean; error: AuditFailure | "plano" | "espera" | "falhou" | null; at: number; unreadPages?: UnreadPages };

async function auditTarget(form: FormData) {
  try {
    return await businessForAction(form?.get("profileId"));
  } catch {
    return null;
  }
}

async function readEveryPage(accountId: string, profileId: string): Promise<UnreadPages | undefined> {
  try {
    const started = await startCrawl(accountId, CRAWL_DEFAULT_PAGES, profileId);
    return started.ok ? undefined : started.code;
  } catch (e) {
    console.error("[site-crawl]", e instanceof Error ? e.message : e);
    return "failed";
  }
}

export async function runAuditAction(_before: RunState | null, form: FormData): Promise<RunState> {
  const target = await auditTarget(form);
  if (!target) return { ok: false, error: "plano", at: Date.now() };
  try {
    const r = await runLimitedAudit(target.accountId, target.business.id);
    if (!r.ok) return { ok: false, error: r.error, at: Date.now() };
    const unreadPages = await readEveryPage(target.accountId, target.business.id);
    revalidatePath("/app/site-audit");
    return { ok: true, error: null, at: Date.now(), unreadPages };
  } catch (e) {
    console.error("[site-audit]", e instanceof Error ? e.message : e);
    return { ok: false, error: "falhou", at: Date.now() };
  }
}

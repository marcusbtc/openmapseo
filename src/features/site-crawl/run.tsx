"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { crawlStatusAction, startCrawlAction } from "./actions";
import { CRAWL_DEFAULT_PAGES } from "./crawl";
import { useWork } from "@/ui/state/use-work";

const PAGE_CHOICES = [10, 25, 50, 100, 200] as const;
const POLL_MS = 3000;

export type RunningCrawl = { id: string; pages: number; max: number };

export function CrawlProgress({ running }: { running: RunningCrawl }) {
  const t = useTranslations("app.siteCrawl");
  const router = useRouter();
  const [pages, setPages] = useState(running.pages);

  useEffect(() => {
    const timer = setInterval(async () => {
      const now = await crawlStatusAction(running.id).catch(() => null);
      if (!now) return;
      setPages(now.pages);
      if (now.status !== "running") {
        clearInterval(timer);
        router.refresh();
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [running.id, router]);

  return (
    <p className="oml-notice" role="status" aria-live="polite" data-crawl="running">
      {t("running", { pages, max: running.max })}
    </p>
  );
}

export function CrawlStart({ profileId }: { profileId: string }) {
  const t = useTranslations("app.siteCrawl");
  const router = useRouter();
  const [pages, setPages] = useState<number>(CRAWL_DEFAULT_PAGES);
  const [error, setError] = useState<string | null>(null);
  const [pending, begin] = useWork();

  const start = () =>
    begin(async () => {
      setError(null);
      const r = await startCrawlAction(profileId, pages).catch(() => ({ ok: false as const, code: "failed" as const }));
      if (!r.ok) return setError(t.has(`errors.${r.code}`) ? t(`errors.${r.code}`) : t("errors.failed"));
      router.refresh();
    });

  return (
    <div className="oml-col sc-run">
      <div className="oml-row sc-run-line">
        <label className="oml-row sc-pages">
          <span className="oml-lb">{t("pagesLabel")}</span>
          <select className="oml-in sc-select" value={pages} onChange={(e) => setPages(Number(e.target.value))} disabled={pending}>
            {PAGE_CHOICES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="oml-btn2" onClick={start} disabled={pending} aria-busy={pending} data-crawl-start="">
          {pending ? t("starting") : t("run")}
        </button>
      </div>
      {error ? (
        <p className="oml-s oml-bad" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

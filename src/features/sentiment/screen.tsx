"use client";

import { WhenBilling } from "@/features/credits/when-billing";
import { dateFormatter } from "@/platform/i18n/dates";
import Link from "@/ui/app/link";
import { useWork } from "@/ui/state/use-work";
import { TableScroll } from "@/ui/app/table-scroll";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { advanceThemesAction, runCompetitorThemesAction, runOwnThemesAction, type SentimentActionResult } from "./actions";
import type { SentimentView } from "./run";
import { compareButton, compareThemes, COMPETITORS_PER_RUN, THEME_ATTR, THEMES, type Theme, type ThemeShare } from "./themes";

type ThemesTexts = {
  ownTitle: string;
  ownLede: string;
  run: (n: number, credits: number) => string;
  running: string;
  priceHint: string;
  aiOff: string;
  noReviews: string;
  analyzedOn: (when: string, n: number) => string;
  failedRun: string;
  theme: string;
  mentioned: string;
  positive: string;
  negative: string;
  themeNames: Record<Theme, string>;
  noThemes: string;
  shareLabel: (theme: string, positive: number, negative: number) => string;
  compareTitle: string;
  compareLede: string;
  noCompetitors: string;
  openCompetitors: string;
  pickLabel: (max: number) => string;
  compare: (n: number, credits: number) => string;
  comparePick: (credits: number) => string;
  readerOff: string;
  reading: string;
  readFailed: string;
  you: string;
  tableLabel: string;
};

type Competitor = { placeId: string; name: string; rating: number | null; reviewCount: number | null };

function ShareTable({ themes, texts }: { themes: ThemeShare[]; texts: ThemesTexts }) {
  if (!themes.length) return <p className="oml-s">{texts.noThemes}</p>;
  return (
    <TableScroll label={texts.theme}>
      <table className="oml-t oml-t-min-s">
        <thead>
          <tr>
            <th scope="col">{texts.theme}</th>
            <th scope="col" className="oml-t-num">
              {texts.mentioned}
            </th>
            <th scope="col">{texts.positive}</th>
            <th scope="col" className="oml-t-num">
              {texts.negative}
            </th>
          </tr>
        </thead>
        <tbody>
          {themes.map((row) => (
            <tr key={row.theme} data-theme={THEME_ATTR[row.theme]}>
              <th scope="row">{texts.themeNames[row.theme]}</th>
              <td className="oml-t-num">{row.reach}%</td>
              <td>
                <span className="rt-share">
                  <span className="oml-bar rt-bar" role="img" aria-label={texts.shareLabel(texts.themeNames[row.theme], row.positiveShare, row.negativeShare)}>
                    <i className="rt-good" style={{ width: `${row.positiveShare}%` }} />
                  </span>
                  <span className="oml-mono oml-s">{row.positiveShare}%</span>
                </span>
              </td>
              <td className="oml-t-num">{row.negativeShare}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

function ComparisonTable({ own, analyses, texts }: { own: SentimentView | null; analyses: SentimentView[]; texts: ThemesTexts }) {
  const ready = analyses.filter((analysis) => analysis.status === "ready" && analysis.placeId);
  const comparison = own?.status === "ready" && ready.length ? compareThemes(own.themes, ready.map((analysis) => ({ id: analysis.id, name: analysis.name, themes: analysis.themes }))) : [];
  if (!comparison.length) return null;
  return (
    <TableScroll label={texts.tableLabel}>
      <table className="oml-t oml-t-min-s" aria-label={texts.tableLabel}>
        <thead>
          <tr>
            <th scope="col">{texts.theme}</th>
            <th scope="col" className="oml-t-num">
              {texts.you}
            </th>
            {ready.map((analysis) => (
              <th key={analysis.id} scope="col" className="oml-t-num">
                {analysis.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {comparison.map((row) => (
            <tr key={row.theme} data-theme={THEME_ATTR[row.theme]}>
              <th scope="row">{texts.themeNames[row.theme]}</th>
              <td className="oml-t-num">{row.own === null ? "–" : `${row.own}%`}</td>
              {row.others.map((other) => (
                <td key={other.id} className="oml-t-num">
                  {other.share === null ? "–" : `${other.share}%`}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

function useThemesTexts(name: string): ThemesTexts {
  const t = useTranslations("app.reviewThemes");
  return {
    ownTitle: t("ownTitle", { name }),
    ownLede: t("ownLede"),
    run: (n, credits) => t("run", { n, credits }),
    running: t("running"),
    priceHint: t("priceHint"),
    aiOff: t("aiOff"),
    noReviews: t("noReviews"),
    analyzedOn: (when, n) => t("analyzedOn", { when, n }),
    failedRun: t("failedRun"),
    theme: t("theme"),
    mentioned: t("mentioned"),
    positive: t("positive"),
    negative: t("negative"),
    themeNames: Object.fromEntries(THEMES.map((theme) => [theme, t(`themes.${theme}`)])) as ThemesTexts["themeNames"],
    noThemes: t("noThemes"),
    shareLabel: (theme, positive, negative) => t("shareLabel", { theme, positive, negative }),
    compareTitle: t("compareTitle"),
    compareLede: t("compareLede"),
    noCompetitors: t("noCompetitors"),
    openCompetitors: t("openCompetitors"),
    pickLabel: (max) => t("pickLabel", { max }),
    compare: (n, credits) => t("compare", { n, credits }),
    comparePick: (credits) => t("comparePick", { credits }),
    readerOff: t("readerOff"),
    reading: t("reading"),
    readFailed: t("readFailed"),
    you: t("you"),
    tableLabel: t("tableLabel"),
  };
}

export function ThemesScreen({
  profileId,
  own,
  ownQuote,
  competitors,
  analyses,
  competitorPrice,
  aiOn,
  readerOn,
  locale,
  profileName,
}: {
  profileId: string;
  own: SentimentView | null;
  ownQuote: { reviews: number; credits: number };
  competitors: Competitor[];
  analyses: SentimentView[];
  competitorPrice: number;
  aiOn: boolean;
  readerOn: boolean;
  locale: string;
  profileName: string;
}) {
  const texts = useThemesTexts(profileName);
  const router = useRouter();
  const [pending, start] = useWork();
  const [result, setResult] = useState<SentimentActionResult | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const when = dateFormatter(locale, { dateStyle: "medium", timeStyle: "short" });
  const readingIds = analyses.filter((analysis) => analysis.status === "reading" || analysis.status === "running").map((analysis) => analysis.id);
  const readingKey = readingIds.join(",");

  useEffect(() => {
    if (!readingKey) return;
    const timer = window.setInterval(async () => {
      const views = await advanceThemesAction(readingKey.split(","));
      if (views.some((view) => view.status === "ready" || view.status === "failed")) router.refresh();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [readingKey, router]);

  const act = (action: () => Promise<SentimentActionResult>) =>
    start(async () => {
      setResult(await action());
      router.refresh();
    });

  const total = competitorPrice * picked.length;
  const compareLabel = compareButton(picked.length, competitorPrice, texts);

  return (
    <>
      {result ? (
        <p className="oml-notice" data-tone={result.ok ? "ok" : "bad"} role={result.ok ? "status" : "alert"}>
          {result.message}
        </p>
      ) : null}
      <section className="oml-card" aria-labelledby="rt-own">
        <div className="oml-col rt-head">
          <h2 id="rt-own" className="oml-h2">
            {texts.ownTitle}
          </h2>
          <p className="oml-p">{texts.ownLede}</p>
        </div>
        {!aiOn ? (
          <p className="oml-notice">{texts.aiOff}</p>
        ) : ownQuote.reviews === 0 ? (
          <p className="oml-s">{texts.noReviews}</p>
        ) : (
          <div className="oml-row rt-run">
            <button type="button" className="oml-btn" disabled={pending} aria-busy={pending} onClick={() => act(() => runOwnThemesAction(profileId, ownQuote.credits))}>
              {pending ? texts.running : texts.run(ownQuote.reviews, ownQuote.credits)}
            </button>
            <WhenBilling uses="text">
              <span className="oml-hint">{texts.priceHint}</span>
            </WhenBilling>
          </div>
        )}
        {own ? (
          own.status === "ready" ? (
            <>
              <p className="oml-s">{texts.analyzedOn(when.format(new Date(own.createdAt)), own.reviewCount)}</p>
              <ShareTable themes={own.themes} texts={texts} />
            </>
          ) : own.status === "failed" ? (
            <p className="oml-s oml-bad">{texts.failedRun}</p>
          ) : null
        ) : null}
      </section>
      <section className="oml-card" aria-labelledby="rt-compare">
        <div className="oml-col rt-head">
          <h2 id="rt-compare" className="oml-h2">
            {texts.compareTitle}
          </h2>
          <p className="oml-p">{texts.compareLede}</p>
        </div>
        {!competitors.length ? (
          <p className="oml-s">
            {texts.noCompetitors}{" "}
            <Link href="/app/competitors">{texts.openCompetitors}</Link>
          </p>
        ) : !aiOn || !readerOn ? (
          <p className="oml-notice">{texts.readerOff}</p>
        ) : (
          <fieldset className="rt-pick">
            <legend className="oml-s">{texts.pickLabel(COMPETITORS_PER_RUN)}</legend>
            {competitors.map((competitor) => {
              const checked = picked.includes(competitor.placeId);
              return (
                <label key={competitor.placeId} className="rt-check">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={pending || (!checked && picked.length >= COMPETITORS_PER_RUN)}
                    onChange={(event) => setPicked(event.target.checked ? [...picked, competitor.placeId] : picked.filter((id) => id !== competitor.placeId))}
                  />
                  <span>{competitor.name}</span>
                </label>
              );
            })}
            <button type="button" className="oml-btn2 rt-compare" disabled={pending || compareLabel.disabled} onClick={() => act(() => runCompetitorThemesAction(profileId, picked, total))}>
              {compareLabel.label}
            </button>
          </fieldset>
        )}
        {analyses.length ? (
          <ul className="rt-status">
            {analyses.map((analysis) => (
              <li key={analysis.id} className="oml-s" data-status={analysis.status}>
                <span>{analysis.name}</span> · {analysis.status === "ready" ? texts.analyzedOn(when.format(new Date(analysis.createdAt)), analysis.reviewCount) : analysis.status === "failed" ? texts.readFailed : texts.reading}
              </li>
            ))}
          </ul>
        ) : null}
        <ComparisonTable own={own} analyses={analyses} texts={texts} />
      </section>
    </>
  );
}

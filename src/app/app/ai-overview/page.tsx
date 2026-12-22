import { Award, Globe, Lightbulb, MessageSquareQuote, Sparkles, TrendingUp } from "lucide-react";
import { activeDiscount } from "@/features/billing/discount";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { EmptyCard, MapTile } from "@/features/reports/parts";
import { VerifyAi } from "@/features/ai-overview/check-button";
import { AiSchedulePanel, type ScheduleData } from "@/features/ai-overview/schedule-panel";
import { readAiSchedule } from "@/features/ai-overview/schedule-store";
import { hourLabel, weekdayNames } from "@/features/campaigns/campaigns-screen";
import { DEFAULT_TIME_ZONE } from "@/features/campaigns/model";
import { screenTitle } from "@/demo/health";
import { AiTabs } from "@/features/ai-overview/tabs";
import { shareOfVoice } from "@/features/ai-overview/mentions";
import { siteDomain } from "@/features/reports/format";
import { requireUser } from "@/platform/auth/session";
import { readAiOverviewState } from "@/features/ai-overview/store";
import { MAX_SEARCHES, ehMotorIa, isAiCountry, summarize, suggestSearches, type AiCountry } from "@/features/ai-overview/read";
import { readPromptSet } from "@/features/ai-prompts/store";
import { enginePrices } from "@/features/ai-overview/charges";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";
import { clientGuard } from "@/features/team/guard";
import { PageHeader } from "@/ui/app/page-header";
import { dateFormatter } from "@/platform/i18n/dates";

export const dynamic = "force-dynamic";

const TIPS = [
  { id: "prices", href: "/app/profile" },
  { id: "words", href: "/app/keywords" },
  { id: "reviews", href: "/app/reviews" },
  { id: "posts", href: "/app/posts" },
] as const;

const LANGUAGE_COUNTRY: Record<string, AiCountry> = { "pt-BR": "BR", es: "MX", en: "US" };
const ENGINE_PRICE = enginePrices();
const MAX_SNIPPET = 1_500;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("aiOverview")) } };
}

export default async function AiOverviewPage() {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const [user, t, locale] = await Promise.all([requireUser(), getTranslations("app.aiOverview"), getLocale()]);
  const real = await readAiOverviewState(user.accountId);
  const [saved, promptSet] = real.profile ? await Promise.all([readAiSchedule(user.accountId, real.profile.id), readPromptSet(user.accountId, real.profile.id)]) : [null, null];
  const state = real;
  const profile = real.profile;
  const shown = profile;
  const actualCity = profile?.city?.trim() || null;
  const city = shown?.city?.trim() || null;
  const site = siteDomain(shown?.site);
  const summary = summarize(state.linhas);
  const analyzed = state.linhas.flatMap((l) => (l.leitura?.hasAnswer && l.leitura.mentions ? [{ cited: l.leitura.cited, mentions: l.leitura.mentions }] : []));
  const voices = profile ? shareOfVoice(analyzed, profile.name, 8) : [];
  const has = summary.verificadas > 0;
  const day = dateFormatter(locale, { day: "numeric", month: "short", year: "numeric" });
  const pct = (n: number) => (summary.verificadas ? Math.round((n / summary.verificadas) * 100) : 0);

  const initialSearches = state.ultimas.buscas.length
    ? state.ultimas.buscas
    : promptSet?.prompts.length
      ? promptSet.prompts.slice(0, MAX_SEARCHES)
      : suggestSearches([String(t.raw("suggest.one")), String(t.raw("suggest.two")), String(t.raw("suggest.three"))], profile?.category ?? null, actualCity);
  const initialEngines = state.ultimas.motores.filter(ehMotorIa);
  const initialCountry: AiCountry = state.ultimas.country ?? (isAiCountry(LANGUAGE_COUNTRY[locale]) ? LANGUAGE_COUNTRY[locale] : "BR");
  const tc = await getTranslations("app.campaigns");
  const zoned = (date: Date, timeZone: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone }).format(date);
  const schedule: ScheduleData | null = saved
    ? {
        searches: saved.searches,
        engines: saved.engines,
        country: saved.country,
        frequency: saved.schedule.frequency,
        weekday: saved.schedule.weekday,
        hour: saved.schedule.hour,
        timeZone: saved.schedule.timeZone,
        active: saved.active,
        next: zoned(saved.nextAt, saved.schedule.timeZone),
        when: tc(`when.${saved.schedule.frequency}`, { day: weekdayNames(locale, saved.schedule.frequency === "monthly" ? "long" : "short")[saved.schedule.weekday] ?? "", hour: hourLabel(saved.schedule.hour, locale) }),
        last: saved.lastAt ? zoned(saved.lastAt, saved.schedule.timeZone) : null,
        lastStatus: saved.lastStatus,
        perRun: saved.cost.perRun,
        perMonth: saved.cost.perMonth,
        grid: saved.grid ? { prompt: saved.grid.prompt, size: saved.grid.size } : null,
        history: saved.history.map((h) => ({ round: h.round, at: day.format(h.at), checked: h.checked, cited: h.cited, percent: h.percent, change: h.change })),
      }
    : null;

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <AiTabs current="checks" />

      {!profile ? (
        <EmptyCard titulo={t("noProfileTitle")} texto={t("noProfileText")} acao={{ href: "/app/profile", rotulo: t("noProfileAction"), principal: true }} />
      ) : null}
      {!shown ? null : (
        <>
          <p className="oml-s cx-report-font">
            {t("profileLine", { name: shown.name })}
            {city ? ` · ${t("city", { city })}` : null}
            {site ? ` · ${site}` : null}
            {has && state.linhas[0] ? ` · ${t("lastCheck", { when: day.format(state.linhas[0].feitaEm) })}` : null}
          </p>

          {has ? (
            <div className="oml-g3 cx-tool-stats">
              <MapTile rotulo={t("checkedLabel")} valor={summary.verificadas} nota={t("checkedWithAnswer", { n: summary.comResposta })} icon={<Sparkles size={15} strokeWidth={1.85} />} accent />
              <MapTile rotulo={t("namedLabel")} valor={`${pct(summary.citado)}%`} nota={t("ofChecks", { n: summary.citado, total: summary.verificadas })} icon={<Award size={15} strokeWidth={1.85} />} />
              <MapTile rotulo={t("sourceLabel")} valor={`${pct(summary.siteFonte)}%`} nota={t("ofChecks", { n: summary.siteFonte, total: summary.verificadas })} icon={<Globe size={15} strokeWidth={1.85} />} />
            </div>
          ) : null}
          {summary.mostCited ? (
            <p className="oml-s cx-tool-meta">
              {t("topLabel")}: {summary.mostCited.nome} · {t("topTimes", { n: summary.mostCited.vezes })}
            </p>
          ) : null}
          {voices.length > 1 ? (
            <section className="oml-card" aria-labelledby="ia-voice" data-ai="voice">
              <h2 id="ia-voice" className="oml-h3">
                {t("voiceTitle")}
              </h2>
              <p className="oml-s">{t("voiceLede")}</p>
              <ul className="cx-report-list">
                {voices.map((v) => (
                  <li key={v.name} className="oml-li">
                    <span className={v.you ? "oml-ok" : undefined}>{v.you ? t("voiceYou", { name: v.name }) : v.name}</span>
                    <span className="oml-s">{t("voiceShare", { percent: v.percent, n: v.answers })}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {profile ? (
            <VerifyAi
              initialSearches={initialSearches}
              initialEngines={initialEngines}
              initialCountry={initialCountry}
              enginePrice={ENGINE_PRICE}
              discount={activeDiscount(new Date())}
              saldo={state.balance}
              configured={state.configured}
              empty={has ? undefined : t("tableEmpty")}
            />
          ) : null}

          {profile ? (
            <AiSchedulePanel
              schedule={schedule}
              initialSearches={initialSearches}
              initialEngines={initialEngines}
              initialCountry={initialCountry}
              enginePrice={ENGINE_PRICE}
              gridCost={saved?.grid ? saved.grid.size * saved.grid.size * saved.grid.engines.reduce((sum, engine) => sum + ENGINE_PRICE[engine], 0) : 0}
              discount={activeDiscount(new Date())}
              weekdays={weekdayNames(locale)}
              hours={Array.from({ length: 24 }, (_, h) => hourLabel(h, locale))}
              defaultTimeZone={DEFAULT_TIME_ZONE}
            />
          ) : null}

          {has ? (
            <section className="oml-card">
              <div className="oml-t-scroll" role="region" aria-label={t("tableLabel")} tabIndex={0}>
                <table className="oml-t">
                  <thead>
                    <tr>
                      <th scope="col">{t("colSearch")}</th>
                      <th scope="col">{t("colEngine")}</th>
                      <th scope="col">{t("colAnswer")}</th>
                      <th scope="col">{t("colYou")}</th>
                      <th scope="col">{t("colSources")}</th>
                      <th scope="col">{t("colOthers")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.linhas.map((l) => {
                      const reading = l.leitura!;
                      return (
                        <tr key={`${l.motor}|${l.busca}`}>
                          <td>{l.busca}</td>
                          <td>{t(`engines.${l.motor}`)}</td>
                          <td>{reading.hasAnswer ? t("yes") : t("noAnswer")}</td>
                          <td className={reading.cited ? "oml-ok" : undefined}>
                            {reading.hasAnswer ? (reading.cited ? t("named") : t("notNamed")) : "—"}
                            {reading.cited && reading.position ? ` · ${t("positionShort", { n: reading.position })}` : null}
                            {reading.cited && reading.sentiment ? ` · ${t(`sentiment.${reading.sentiment}`)}` : null}
                          </td>
                          <td>
                            {reading.sources.length}
                            {reading.siteIsSource ? ` · ${t("yourSite")}` : null}
                          </td>
                          <td>{reading.others.slice(0, 3).join(", ") || "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {state.linhas.some((l) => l.leitura?.hasAnswer) ? (
            <section className="oml-card" aria-labelledby="ia-disse">
              <h2 id="ia-disse" className="oml-h3 oml-section-title">
                <span className="oml-section-icon" aria-hidden="true">
                  <MessageSquareQuote size={15} strokeWidth={1.85} />
                </span>
                <span>{t("saidTitle")}</span>
              </h2>
                <ul className="cx-report-list">
                  {state.linhas
                    .filter((l) => l.leitura?.hasAnswer)
                    .map((l) => {
                      const reading = l.leitura!;
                      const snippet = reading.text.length > MAX_SNIPPET ? `${reading.text.slice(0, MAX_SNIPPET).trimEnd()}…` : reading.text;
                      return (
                        <li key={`${l.motor}|${l.busca}`} className="oml-li">
                          <details className="oml-fold cx-report-text">
                            <summary>
                              {l.busca} · {t(`engines.${l.motor}`)}
                            </summary>
                            <p className="oml-s cx-report-reply">
                              {snippet}
                            </p>
                            {reading.sources.length ? (
                              <p className="oml-s">
                                {t("sourcesShort")}{" "}
                                {reading.sources.map((f, i) => (
                                  <span key={f.domain}>
                                    {i ? ", " : null}
                                    {f.url ? (
                                      <a href={f.url} target="_blank" rel="noopener noreferrer nofollow">
                                        {f.domain}
                                      </a>
                                    ) : (
                                      f.domain
                                    )}
                                  </span>
                                ))}
                              </p>
                            ) : null}
                          </details>
                        </li>
                      );
                    })}
                </ul>
            </section>
          ) : null}
          {state.runs.length ? (
            <section className="oml-card" aria-labelledby="ia-tendencia">
              <h2 id="ia-tendencia" className="oml-h3 oml-section-title">
                <span className="oml-section-icon" aria-hidden="true">
                  <TrendingUp size={15} strokeWidth={1.85} />
                </span>
                <span>{t("trendTitle")}</span>
              </h2>
                <ul className="cx-report-list">
                  {state.runs.map((r) => (
                    <li key={r.run} className="oml-li">
                      <span className="oml-s">{day.format(r.feitaEm)}</span>
                      <span className="oml-s">{t("trendRow", { n: r.citado, total: r.verificadas })}</span>
                    </li>
                  ))}
                </ul>
            </section>
          ) : null}
        </>
      )}

      <section className="oml-card" aria-labelledby="ia-dicas">
        <h2 id="ia-dicas" className="oml-h3 oml-section-title">
          <span className="oml-section-icon" aria-hidden="true">
            <Lightbulb size={15} strokeWidth={1.85} />
          </span>
          <span>{t("tipsTitle")}</span>
        </h2>
        <ul className="cx-report-list">
          {TIPS.map((d) => (
            <li key={d.id} className="oml-li">
              <div className="oml-col cx-report-text">
                <span>{t(`tips.${d.id}.title`)}</span>
                <span className="oml-s">{t(`tips.${d.id}.text`)}</span>
              </div>
              <Link href={d.href} className="oml-btn3 oml-sm cx-report-link">
                {t(`tips.${d.id}.action`)}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <details className="oml-fold oml-fold-box">
        <summary>{t("readTitle")}</summary>
        <p className="oml-s">{t("readText")}</p>
        <p className="oml-s">
          {t("sourcePrefix")} <Link href="/app/keywords">{t("sourceLink")}</Link>
        </p>
      </details>
    </div>
  );
}

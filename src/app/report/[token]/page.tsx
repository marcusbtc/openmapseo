import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";

import { contrast } from "@/ui/accessible-color";
import { textColor } from "@/features/reports/brand-base";
import { shortDate, monthName, nextPeriod, type ReportLanguage } from "@/features/reports/report-period";
import { sections } from "@/features/reports/report-sections";
import { markOpened } from "@/features/reports/monthly-store";
import { reportTranslator } from "@/features/reports/copy";

import { reportByToken } from "@/features/reports/load-shared";
import { reportUnlocked } from "@/features/reports/lock-server";
import { ReportLock } from "@/features/reports/report-lock";
import { BrandMark } from "@/features/reports/brand-mark";
import { SharedKpis } from "@/features/reports/shared-kpis";
import { SharedSections } from "@/features/reports/shared-sections";
import { LOGO_COLOR, LOGO_DOT_COLOR } from "@/ui/app/logo";

import "@/features/reports/shared-report.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ v?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const finding = await reportByToken((await params).token);
  if (!finding) return { title: { absolute: "404" }, robots: { index: false, follow: false } };
  const t = reportTranslator(finding.idioma);
  const open = await reportUnlocked(finding.rel);
  const title = open ? `${t("title")}: ${finding.dados.client.name} · ${finding.marca.name}` : `${t("title")} · ${finding.marca.name}`;
  return {
    title: { absolute: title },
    description: t("title"),
    openGraph: { title, siteName: finding.marca.name },
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

function monthInPhrase(period: string, language: ReportLanguage): string {
  const m = monthName(period, language);
  return language === "en" ? m : m.charAt(0).toLowerCase() + m.slice(1);
}

export default async function ClientReportPage({ params, searchParams }: Props) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const finding = await reportByToken(token);
  if (!finding) notFound();
  const { rel, dados: d, idioma, marca } = finding;
  const t = reportTranslator(idioma);
  if (!(await reportUnlocked(rel))) {
    const accent = marca.color;
    const lockStyle = { "--rp-accent": accent, "--rp-about-accent": textColor(accent), "--rp-accent-navy": contrast(accent, LOGO_COLOR) >= 3 ? accent : LOGO_DOT_COLOR } as CSSProperties;
    return (
      <main className="rp rp-locked" style={lockStyle} lang={idioma as ReportLanguage}>
        <header className="rp-top">
          <nav className="rp-nav">
            <BrandMark brand={marca} />
          </nav>
        </header>
        <div className="rp-body">
          <ReportLock
            token={token}
            texts={{ title: t("lock.title"), lede: t("lock.lede"), label: t("lock.label"), submit: t("lock.submit"), checking: t("lock.checking"), wrong: t("lock.wrong"), throttled: t("lock.throttled") }}
          />
          {marca.showProduct ? <p className="rp-lock-credit">{t("madeWith")}</p> : null}
        </div>
      </main>
    );
  }
  if (sp.v !== "app") await markOpened(rel.id, rel.openedAt !== null).catch(() => undefined);

  const month = monthName(d.period, idioma);
  const num = (n: number, houses = 0) => n.toLocaleString(idioma, { minimumFractionDigits: houses, maximumFractionDigits: houses });
  const accent = marca.color;
  const accentOnNavy = contrast(accent, LOGO_COLOR) >= 3 ? accent : LOGO_DOT_COLOR;
  const style = { "--rp-accent": accent, "--rp-about-accent": textColor(accent), "--rp-accent-navy": accentOnNavy } as CSSProperties;
  const sub = [d.client.category, d.client.city].filter(Boolean).join(" · ");

  const all = sections(d, t, idioma);
  const plan = all.find((s) => s.id === "plano");
  const cards = all.filter((s) => s.id !== "plano");

  return (
    <main className="rp" style={style} lang={idioma as ReportLanguage}>
      <header className="rp-top">
        <nav className="rp-nav">
          <BrandMark brand={marca} />
          <a className="rp-pdf" href={`/report/${encodeURIComponent(token)}/pdf`}>
            {t("downloadPdf")}
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 2v8m0 0 3.5-3.5M8 10 4.5 6.5M3 13h10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </nav>

        <div className="rp-hero">
          <p className="rp-badge">
            <span>{t("title")}</span>
            {d.partial ? t("periodPartial", { month }) : t("period", { month })}
          </p>
          <h1 className="rp-title">{d.client.name}</h1>
          {sub ? <p className="rp-sub">{sub}</p> : null}
        </div>

        <SharedKpis d={d} t={t} num={num} />
      </header>

      <div className="rp-body">
        {plan ? (
          <section className="rp-plan" aria-labelledby="rp-plano">
            <p className="rp-plan-k">{t("ui.planKicker")}</p>
            <h2 id="rp-plano" className="rp-plan-h">
              {t("ui.planLead", { month: monthInPhrase(nextPeriod(d.period), idioma) })}
            </h2>
            <ol className="rp-steps">
              {plan.linhas.map((l, i) => (
                <li key={i}>
                  <span className="rp-step-n rp-mono">{i + 1}</span>
                  <span>{l}</span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        <h2 className="rp-section-title">{t("ui.details")}</h2>
        <SharedSections cards={cards} d={d} num={num} t={t} language={idioma} />

        <footer className="rp-footer">
          <p>{t("ui.preparedBy", { brand: marca.name })}</p>
          <p>{t("footer", { date: shortDate(d.generatedAt, idioma) })}</p>
          {marca.footer ? <p>{marca.footer}</p> : null}
          {marca.showProduct ? <p>{t("madeWith")}</p> : null}
        </footer>
      </div>
    </main>
  );
}

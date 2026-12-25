import { Download } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";

import { textColor } from "@/features/reports/brand/brand-base";
import { shortDate, monthName } from "@/features/reports/monthly/report-period";
import { reportStory } from "@/features/reports/shared-report/report-story";
import { markOpened } from "@/features/reports/monthly/monthly-store";
import { reportTranslator } from "@/features/reports/copy";

import { reportByToken } from "@/features/reports/shared-report/load-shared";
import { reportUnlocked } from "@/features/reports/shared-report/lock-server";
import { ReportLock } from "@/features/reports/shared-report/report-lock";
import { BrandMark } from "@/features/reports/brand/brand-mark";
import { StoryView } from "@/features/reports/shared-report/story-view";

import "@/features/home/dashboard.css";
import "@/features/reports/shared-report/shared-report.css";
import "@/features/reports/shared-report/story.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ v?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const finding = await reportByToken((await params).token);
  if (!finding) return { title: { absolute: "404" }, robots: { index: false, follow: false } };
  const t = reportTranslator(finding.language);
  const open = await reportUnlocked(finding.rel);
  const title = open ? `${t("title")}: ${finding.dados.client.name} · ${finding.brand.name}` : `${t("title")} · ${finding.brand.name}`;
  return {
    title: { absolute: title },
    description: t("title"),
    openGraph: { title, siteName: finding.brand.name },
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

const accentStyle = (accent: string) => ({ "--rp-accent": accent, "--rp-about-accent": textColor(accent), "--rp-accent-navy": accent }) as CSSProperties;

export default async function ClientReportPage({ params, searchParams }: Props) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const finding = await reportByToken(token);
  if (!finding) notFound();
  const { rel, dados: d, language, brand, hideNext } = finding;
  const t = reportTranslator(language);
  if (!(await reportUnlocked(rel))) {
    return (
      <main className="rp cr" style={accentStyle(brand.color)} lang={language}>
        <header className="cr-top">
          <nav className="cr-bar">
            <BrandMark brand={brand} />
          </nav>
        </header>
        <div className="cr-page">
          <ReportLock
            token={token}
            texts={{ title: t("lock.title"), lede: t("lock.lede"), label: t("lock.label"), submit: t("lock.submit"), checking: t("lock.checking"), wrong: t("lock.wrong"), throttled: t("lock.throttled") }}
          />
          {brand.showProduct ? <p className="rp-lock-credit">{t("madeWith")}</p> : null}
        </div>
      </main>
    );
  }
  if (sp.v !== "app") await markOpened(rel.id, rel.openedAt !== null).catch(() => undefined);

  const month = monthName(d.period, language);
  const story = reportStory(d, t, language, { hideNext });
  const about = [d.client.category, d.client.city].filter(Boolean).join(" · ");

  return (
    <main className="rp cr" style={accentStyle(brand.color)} lang={language}>
      <header className="cr-top">
        <nav className="cr-bar">
          <BrandMark brand={brand} />
          <a className="cr-pdf" href={`/report/${encodeURIComponent(token)}/pdf`}>
            <Download size={16} strokeWidth={1.75} aria-hidden="true" />
            {t("downloadPdf")}
          </a>
        </nav>
      </header>

      <div className="cr-page">
        <div className="cr-intro">
          <p className="cr-when">
            {t("title")} · {d.partial ? t("periodPartial", { month }) : t("period", { month })}
          </p>
          <h1 className="cr-name">{d.client.name}</h1>
          {about ? <p className="cr-when">{about}</p> : null}
          <p className="cr-lead">
            {story.headline} {story.headlineNote ? <span data-direction={story.headlineDirection}>{story.headlineNote}</span> : null}
          </p>
        </div>

        <StoryView story={story} client={d.client.name} t={t} day={(iso) => shortDate(iso, language)} />

        <footer className="cr-foot">
          <p>{t("ui.preparedBy", { brand: brand.name })}</p>
          {brand.footer ? <p>{brand.footer}</p> : null}
          <p>{t("footer", { date: shortDate(d.generatedAt, language) })}</p>
          {brand.showProduct ? <p>{t("madeWith")}</p> : null}
        </footer>
      </div>
    </main>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";

import { proposalTranslator } from "@/features/proposals/copy";
import { proposalDate, proposalSections } from "@/features/proposals/pdf";
import { proposalByToken } from "@/features/proposals/store";
import { BrandMark } from "@/features/reports/brand-mark";
import { textColor } from "@/features/reports/brand-base";
import { contrast } from "@/ui/accessible-color";

import "@/features/reports/shared-report.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

const NAVY = "#092742";
const LIME = "#D1E231";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await proposalByToken((await params).token);
  if (!found) return { title: { absolute: "404" }, robots: { index: false, follow: false } };
  const t = proposalTranslator(found.language);
  const title = `${t("pageTitle", { name: found.row.prospectName })} · ${found.brand.name}`;
  return { title: { absolute: title }, description: t("intro"), openGraph: { title, siteName: found.brand.name }, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function SharedProposalPage({ params }: Props) {
  const { token } = await params;
  const found = await proposalByToken(token);
  if (!found) notFound();
  const { row, findings, offer, language, brand } = found;
  const t = proposalTranslator(language);
  const accent = brand.color;
  const style = { "--rp-accent": accent, "--rp-about-accent": textColor(accent), "--rp-accent-navy": contrast(accent, NAVY) >= 3 ? accent : LIME } as CSSProperties;
  const sub = [findings.business.category, findings.business.city].filter(Boolean).join(" · ");
  const sections = proposalSections({ prospectName: row.prospectName, findings, offer, createdAt: row.createdAt }, t, language);
  return (
    <main className="rp" style={style} lang={language}>
      <header className="rp-top">
        <nav className="rp-nav">
          <BrandMark brand={brand} />
          <a className="rp-pdf" href={`/proposal/${encodeURIComponent(token)}/pdf`}>
            {t("downloadPdf")}
          </a>
        </nav>
        <div className="rp-hero">
          <p className="rp-badge">
            <span>{t("kicker")}</span>
            {t("preparedBy", { brand: brand.name, date: proposalDate(row.createdAt, language) })}
          </p>
          <h1 className="rp-title">{row.prospectName}</h1>
          {sub ? <p className="rp-sub">{sub}</p> : null}
        </div>
      </header>
      <div className="rp-body">
        <p className="rp-sub-num">{t("intro")}</p>
        <div className="rp-grid">
          {sections.map((s) => (
            <section key={s.id} className="rp-card" data-wide={s.id === "offer" || s.id === "steps" ? "" : undefined} aria-labelledby={`pp-${s.id}`}>
              <h2 id={`pp-${s.id}`} className="rp-h2">
                {s.title}
              </h2>
              {s.lead ? <p className="rp-number">{s.lead}</p> : null}
              <ul className="rp-lines">
                {s.lines.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <footer className="rp-footer">
          {findings.readAt ? <p>{t("dataNote", { date: proposalDate(new Date(findings.readAt), language) })}</p> : null}
          {brand.footer ? <p>{brand.footer}</p> : null}
          {brand.showProduct ? <p>{t("madeWith")}</p> : null}
        </footer>
      </div>
    </main>
  );
}

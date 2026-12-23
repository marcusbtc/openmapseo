import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "@/ui/app/link";

import { PageHeader } from "@/ui/app/page-header";
import { PrintButton } from "@/ui/app/print-button";
import { LOGO_DOT_COLOR, LOGO_PIN } from "@/ui/app/logo";
import { screenTitle } from "@/demo/health";
import { screenTarget } from "@/features/extension/business-target";
import { COST, reviewCard, cameFromLink } from "@/features/extension/target";

import "@/ui/app/reviews-posts.css";
import "@/features/reviews/review-card.css";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("reviewCard")) } };
}

function Pino() {
  return (
    <svg width={28} height={28} viewBox="4 3 40 40" aria-hidden="true" className="cx-card-qr-pin">
      <defs>
        <mask id="oml-recorte-cartao" maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
          <rect width="48" height="48" fill="#fff" />
          <circle cx="23" cy="18" r="7.7" fill="#000" />
          <path d="M27.8 22.8l5.2 5.2" stroke="#000" strokeWidth="3.2" strokeLinecap="round" />
        </mask>
      </defs>
      <path d={LOGO_PIN} fill="currentColor" mask="url(#oml-recorte-cartao)" />
      <circle cx="23" cy="18" r="5.1" fill={LOGO_DOT_COLOR} />
    </svg>
  );
}

export default async function ReviewCard({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const sp = await searchParams;
  const screen = await businessScreen("/app/review-card", sp);
  if (screen.notice) return screen.notice;
  const [t, { target, own }] = await Promise.all([getTranslations("app.alvo"), screenTarget(sp, screen.business?.id ?? null)]);
  const card = await reviewCard(target);
  const origin = own ? t("sectionBusiness") : cameFromLink(sp) ? t("sectionLink") : t("section");
  return (
    <div className="oml-page ap">
      <PageHeader title={t("cardTitle")} lede={t("cardLede")}>
        <BusinessSelect />
      </PageHeader>
      {target ? (
        <p className="oml-s cx-card-qr-target" data-target="">
          <span>{origin}</span>
          {target.name ? <span>{target.name}</span> : null}
          {target.placeId ? (
            <span>
              {t("placeId")} <code>{target.placeId}</code>
            </span>
          ) : null}
          <span>{t("cost", { n: COST.card })}</span>
        </p>
      ) : null}
      {card ? (
        <div className="cx-card-qr-column">
          <section className="oml-card oml-roomy cx-card-qr" data-align="center" aria-labelledby="card-avaliacao">
            <Pino />
            <h2 id="card-avaliacao">{target?.name ?? t("cardTitle")}</h2>
            <div className="cx-card-qr-code" dangerouslySetInnerHTML={{ __html: card.svg }} />
            <p className="cx-card-qr-callout">{t("cardScan")}</p>
            <p className="cx-card-qr-link">
              {t("cardLink")}: <a href={card.link}>{card.link}</a>
            </p>
          </section>
          <PrintButton label={t("print")} />
        </div>
      ) : (
        <section className="oml-empty">
          <p className="oml-p">{t("cardNeedsPlace")}</p>
          <Link className="oml-btn" href="/app/extension">
            {t("cardOpenExtension")}
          </Link>
        </section>
      )}
    </div>
  );
}

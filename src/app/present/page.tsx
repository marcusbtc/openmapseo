import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { cache, type CSSProperties } from "react";

import { CLIENT_VIEW } from "@/features/pre-analysis/address";
import { presentTranslator } from "@/features/present/copy";
import { PresentDeck } from "@/features/present/deck";
import { readPresentSource } from "@/features/present/model";
import { slideNodes } from "@/features/present/slides";
import { loadDeck } from "@/features/present/store";
import { isProposalLanguage } from "@/features/proposals/model";
import { proposalTranslator } from "@/features/proposals/copy";
import { proposalDate } from "@/features/proposals/pdf";
import { BrandMark } from "@/features/reports/brand-mark";
import { textColor } from "@/features/reports/brand-base";
import { currentScope } from "@/features/team/scope";
import { contrast } from "@/ui/accessible-color";

import "@/features/reports/shared-report.css";
import "@/features/present/present.css";

export const dynamic = "force-dynamic";

const NAVY = "#092742";
const LIME = "#D1E231";

type Props = { searchParams: Promise<{ from?: string | string[]; view?: string | string[] }> };

const loadFor = cache(async (from: string | null, clientView: boolean) => {
  const source = readPresentSource(from);
  const scope = await currentScope();
  if (!scope || !source) return { scope, deck: null };
  const locale = await getLocale();
  return { scope, deck: await loadDeck(scope.accountId, scope.perfis, source, isProposalLanguage(locale) ? locale : "en", clientView) };
});

const deckOf = async (searchParams: Props["searchParams"]) => {
  const sp = await searchParams;
  return loadFor(typeof sp.from === "string" ? sp.from : null, sp.view === CLIENT_VIEW);
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { deck } = await deckOf(searchParams);
  const base: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };
  return deck ? { ...base, title: { absolute: presentTranslator(deck.language)("pageTitle", { name: deck.businessName }) } } : base;
}

export default async function PresentPage({ searchParams }: Props) {
  const { scope, deck } = await deckOf(searchParams);
  if (!scope) redirect("/login");
  if (!deck) notFound();
  const t = presentTranslator(deck.language);
  const tp = proposalTranslator(deck.language);
  const accent = deck.brand.color;
  const brandColor = contrast(accent, NAVY) >= 3 ? accent : LIME;
  const style = { "--pr-brand": brandColor, "--pr-brand-ink": textColor(brandColor), "--rp-accent-navy": brandColor } as CSSProperties;
  const date = proposalDate(deck.readAt ? new Date(deck.readAt) : new Date(), deck.language);
  const slides = slideNodes(deck.slides, { t, tp, language: deck.language, brandName: deck.brand.name, date });
  return (
    <div style={style} lang={deck.language} className="pr-page">
      <PresentDeck
        slides={slides}
        backHref={deck.backHref}
        labels={{ previous: t("previous"), next: t("next"), fullscreen: t("fullscreen"), exit: t("exit"), counter: t("counter"), position: t("position"), keys: t("keys") }}
        header={
          <div className="pr-who">
            <BrandMark brand={deck.brand} />
            <h1 className="pr-name">{deck.businessName}</h1>
          </div>
        }
      />
      {deck.brand.showProduct ? <p className="pr-made">{tp("madeWith")}</p> : null}
    </div>
  );
}

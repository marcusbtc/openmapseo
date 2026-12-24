import { screenTitle } from "@/demo/health";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { GridOverTime, GridRepeat, readGridTracking } from "@/features/tracking/blocks";
import { suggestConfig } from "@/features/keyword-suggestions/config";
import { readKeywordList } from "@/features/keyword-lists/store";
import "@/features/keyword-suggestions/suggestions.css";
import type { RunGridProps } from "@/features/grid/run-grid";
import { runOptions } from "@/features/grid/run-options";
import { FirstScan, NextScan } from "@/features/grid/scan-plan";
import { PreviousScans } from "@/features/grid/previous-scans";
import { PLAN_TEXT_KEYS, type PlanTexts } from "@/features/grid/plan";
import { GridEmpty, GridScreen } from "@/features/grid/grid-screen";
import { GRID_TEXTS_EN, type GridTexts } from "@/features/grid/grid-texts";
import { readingView } from "@/features/grid/grid-view";
import { previewPlace, readGridState } from "@/features/grid/store";
import { gridLinks, ownerPdfPath } from "@/features/grid/share-links";
import { GridSharePanel } from "@/features/grid/share-panel";
import { gridAccess } from "@/features/grid/share-store";
import { GridTabs } from "@/features/grid/tabs";
import { publicUrl } from "@/platform/config";
import { DEFAULT_SIZE, DEFAULT_SPACING, oddSize, oddSizes, readKeyword, readSize } from "@/features/grid/model";

import { regularTemplate } from "@/features/billing/discount-texts";

import "@/features/grid/grid.css";
import type { PageQuery } from "@/features/businesses/address";
import { itemScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { currentScope, hasPermission } from "@/features/team/scope";
import Link from "@/ui/app/link";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("grid")) } };
}

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const LIST_CHIPS = 30;

export default async function GridPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const sp = await searchParams;
  const asked = typeof sp.leitura === "string" ? sp.leitura : null;
  const screen = await itemScreen("/app/grid", sp, asked === null ? null : async (accountId) => (await gridAccess(accountId, asked))?.profileId ?? null);
  if (screen.notice) return screen.notice;
  const [t, discountText, lang, scope, canWrite] = await Promise.all([getTranslations("app.grid"), getTranslations("discount"), getLocale(), currentScope(), hasPermission("escrever")]);
  const texts = Object.fromEntries(Object.keys(GRID_TEXTS_EN).map((key) => [key, String(t.raw(key))])) as GridTexts;
  const rawSize = typeof sp.n === "string" ? sp.n : undefined;
  const noProfile = (
    <section className="oml-empty" data-grid="no-profile">
      <p className="oml-p">{texts.noProfile}</p>
      <Link className="oml-btn" href="/app/profile">
        {texts.connect}
      </Link>
    </section>
  );

  const state = scope && screen.business ? await readGridState(scope.accountId, asked, screen.business.id) : null;
  if (!scope || !state?.profile) return <GridEmpty lang={lang} texts={texts} aviso={noProfile} />;

  const { accountId } = scope;
  const { profile, leitura, previous, balance } = state;
  const kilometers = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const { runTexts, levels, spacings } = runOptions({ t, texts, balance, kilometers });
  const sizes = oddSizes();
  const savedList = typeof sp.list === "string" ? await readKeywordList(accountId, sp.list, profile.id, scope.perfis) : null;
  const listKeyword = savedList?.items[0]?.keyword;
  const requestedKeyword = typeof sp.q === "string" && sp.q.trim() ? readKeyword(sp.q) : listKeyword ? readKeyword(listKeyword) : (leitura?.palavra ?? profile.category?.trim().toLowerCase() ?? "");
  const suggest = await suggestConfig(
    accountId,
    profile.id,
    savedList ? { initial: savedList.items.slice(0, LIST_CHIPS).map((i) => ({ keyword: i.keyword, source: "list" as const, searches: null, below: null })), fixed: true, titleKey: "listTitle" } : {},
  );
  const requestedSize = oddSize(readSize(rawSize, leitura?.tamanho ?? DEFAULT_SIZE));
  const run: RunGridProps = {
    profileId: profile.id,
    t: runTexts,
    palavra: requestedKeyword,
    tamanho: requestedSize,
    spacing: leitura?.spacing ?? DEFAULT_SPACING,
    sizes,
    spacings,
    levels,
    regularText: regularTemplate(discountText as unknown as (key: string, values?: Record<string, string | number>) => string),
    saldo: balance,
    suggest,
  };
  const formKey = `${profile.id}-${leitura?.id ?? "nova"}-${requestedKeyword}-${requestedSize}-${savedList?.id ?? ""}`;
  const planTexts = Object.fromEntries(PLAN_TEXT_KEYS.map((key) => [key, texts[key]])) as PlanTexts;

  const business = <BusinessSelect />;
  const tabs = <GridTabs current="map" />;
  const place = await previewPlace(accountId, profile.id);

  const plan = { texts, planTexts, lang, name: profile.name, place, run, formKey };

  const readOnly = canWrite ? null : (
    <p className="oml-notice" data-grid="read-only" role="status">
      {t("readOnly")}
    </p>
  );

  if (!leitura) return <GridEmpty lang={lang} texts={texts} tabs={tabs} business={business} aviso={readOnly ?? <FirstScan {...plan} />} />;

  const list = previous.length > 1 ? <PreviousScans texts={texts} lang={lang} kilometers={kilometers} previous={previous} currentId={leitura.id} /> : null;

  const [access, base, tracked] = await Promise.all([gridAccess(accountId, leitura.id), publicUrl(), requestedKeyword ? readGridTracking(accountId, profile.id, requestedKeyword) : null]);
  const repeat = tracked ? <GridRepeat tracking={tracked} size={requestedSize} /> : null;
  const tracking = tracked ? <GridOverTime tracking={tracked} /> : null;
  const share = <GridSharePanel key={leitura.id} gridId={leitura.id} initialUrl={access?.token ? gridLinks(base, access.token).page : null} pdfHref={ownerPdfPath(leitura.id)} />;

  const next = readOnly ?? <NextScan {...plan} leitura={leitura} />;
  const jump = readOnly ? null : (
    <a className="oml-btn2" href="#gr-next" data-grid="run-again">
      {texts.runAgain}
    </a>
  );

  return <GridScreen lang={lang} texts={texts} vista={readingView({ nome: profile.name, leitura })} form={jump} previous={list} tabs={tabs} repeat={repeat} tracking={tracking} share={share} business={business} next={next} />;
}

import { screenTitle } from "@/demo/health";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { GridTracking } from "@/features/tracking/blocks";
import { suggestConfig } from "@/features/keyword-suggestions/config";
import { readKeywordList } from "@/features/keyword-lists/store";
import "@/features/keyword-suggestions/suggestions.css";
import type { RunGridProps } from "@/features/grid/run-grid";
import { runOptions } from "@/features/grid/run-options";
import { FirstScan, NextScan } from "@/features/grid/scan-plan";
import { PreviousScans } from "@/features/grid/previous-scans";
import { GridBusiness } from "@/features/grid/business";
import { PLAN_TEXT_KEYS, type PlanTexts } from "@/features/grid/plan";
import { GridEmpty, GridScreen } from "@/features/grid/grid-screen";
import { GRID_TEXTS_EN, type GridTexts } from "@/features/grid/grid-texts";
import { readingView } from "@/features/grid/grid-view";
import { previewPlace, readGridState } from "@/features/grid/store";
import { gridLinks, ownerPdfPath } from "@/features/grid/share-links";
import { GridSharePanel } from "@/features/grid/share-panel";
import { gridAccess } from "@/features/grid/share-store";
import { publicUrl } from "@/platform/config";
import { DEFAULT_SIZE, DEFAULT_SPACING, oddSize, oddSizes, readKeyword, readSize } from "@/features/grid/model";

import { regularTemplate } from "@/features/billing/discount-texts";
import { context } from "@/platform/app-context";

import "@/features/businesses/businesses.css";
import "@/features/grid/grid.css";
import { setPrimaryAction } from "@/features/businesses/actions";
import { clientGuard } from "@/features/team/guard";
import { sees } from "@/features/team/roles";
import { currentScope, hasPermission } from "@/features/team/scope";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/prisma";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("grid")) } };
}

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const LIST_CHIPS = 30;

export default async function GridPage({
  searchParams,
}: {
  searchParams: Promise<{ n?: string | string[]; q?: string | string[]; leitura?: string | string[]; list?: string | string[] }>;
}) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const sp = await searchParams;
  const [t, discountText, lang, c] = await Promise.all([getTranslations("app.grid"), getTranslations("discount"), getLocale(), context()]);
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

  if (!c?.accountId) return <GridEmpty lang={lang} texts={texts} aviso={noProfile} />;

  const state = await readGridState(c.accountId, typeof sp.leitura === "string" ? sp.leitura : null);
  if (!state.profile) {
    return <GridEmpty lang={lang} texts={texts} aviso={noProfile} />;
  }

  const { profile, leitura, previous, balance } = state;
  const kilometers = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const { runTexts, levels, spacings } = runOptions({ t, texts, balance, kilometers });
  const sizes = oddSizes();
  const scopeNow = await currentScope();
  const savedList = typeof sp.list === "string" && scopeNow ? await readKeywordList(c.accountId, sp.list, scopeNow.perfis) : null;
  const listKeyword = savedList?.items[0]?.keyword;
  const requestedKeyword = typeof sp.q === "string" && sp.q.trim() ? readKeyword(sp.q) : listKeyword ? readKeyword(listKeyword) : (leitura?.palavra ?? profile.category?.trim().toLowerCase() ?? "");
  const suggest = await suggestConfig(
    c.accountId,
    profile.id,
    savedList ? { initial: savedList.items.slice(0, LIST_CHIPS).map((i) => ({ keyword: i.keyword, source: "list" as const, searches: null, below: null })), fixed: true, titleKey: "listTitle" } : {},
  );
  const requestedSize = oddSize(readSize(rawSize, leitura?.tamanho ?? DEFAULT_SIZE));
  const tracking = requestedKeyword ? <GridTracking accountId={c.accountId} palavra={requestedKeyword} tamanho={requestedSize} /> : null;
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

  const [session, withGoogle, scope, canWrite, businessText] = await Promise.all([
    auth(),
    prisma.connectedAccount.count({ where: { accountId: c.accountId, network: "GOOGLE_BUSINESS" } }),
    currentScope(),
    hasPermission("escrever"),
    getTranslations("app.empresas"),
  ]);
  const role = session?.user?.role;
  const business = (
    <GridBusiness
      options={state.perfis.filter((p) => sees(scope?.perfis ?? null, p.id))}
      current={profile.id}
      canEdit={(role === "CLIENT_ADMIN" || role === "SUPER_ADMIN") && canWrite}
      withGoogle={withGoogle > 0}
      label={businessText("pickerLabel")}
      swap={setPrimaryAction}
    />
  );

  const place = await previewPlace(c.accountId, profile.id);

  const plan = { texts, planTexts, lang, name: profile.name, place, run, formKey };

  const readOnly = canWrite ? null : (
    <p className="oml-notice" data-grid="read-only" role="status">
      {t("readOnly")}
    </p>
  );

  if (!leitura) return <GridEmpty lang={lang} texts={texts} business={business} aviso={readOnly ?? <FirstScan {...plan} />} />;

  const list = previous.length > 1 ? <PreviousScans texts={texts} lang={lang} kilometers={kilometers} previous={previous} currentId={leitura.id} /> : null;

  const [access, base] = await Promise.all([gridAccess(c.accountId, leitura.id), publicUrl()]);
  const share = <GridSharePanel key={leitura.id} gridId={leitura.id} initialUrl={access?.token ? gridLinks(base, access.token).page : null} pdfHref={ownerPdfPath(leitura.id)} />;

  const next = readOnly ?? <NextScan {...plan} leitura={leitura} />;
  const jump = readOnly ? null : (
    <a className="oml-btn2" href="#gr-next" data-grid="run-again">
      {texts.runAgain}
    </a>
  );

  return <GridScreen lang={lang} texts={texts} vista={readingView({ nome: profile.name, leitura })} form={jump} previous={list} tracking={tracking} share={share} business={business} next={next} />;
}

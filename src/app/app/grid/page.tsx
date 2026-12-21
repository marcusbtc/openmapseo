import { screenTitle } from "@/demo/health";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { GridTracking } from "@/features/tracking/blocks";
import { suggestConfig } from "@/features/keyword-suggestions/config";
import { readKeywordList } from "@/features/keyword-lists/store";
import "@/features/keyword-suggestions/suggestions.css";
import { RunGrid, type LevelOption, type RunGridProps, type RunTexts, type SpacingOption } from "@/features/grid/run-grid";
import { GridBusiness } from "@/features/grid/business";
import { GridPlan } from "@/features/grid/grid-plan";
import { PLAN_TEXT_KEYS, type PlanTexts } from "@/features/grid/plan";
import { GridEmpty, GridScreen } from "@/features/grid/grid-screen";
import { GRID_TEXTS_EN, type GridTexts } from "@/features/grid/grid-texts";
import { readingView } from "@/features/grid/grid-view";
import { previewPlace, readGridState } from "@/features/grid/store";
import { CENTER_REACH_KM } from "@/features/grid/grid-center";
import { gridLinks, ownerPdfPath } from "@/features/grid/share-links";
import { GridSharePanel } from "@/features/grid/share-panel";
import { gridAccess } from "@/features/grid/share-store";
import { publicUrl } from "@/platform/config";
import { gridCost, gridRegularCost, listLevelRate, DEFAULT_SIZE, DEFAULT_SPACING, GRID_LEVELS, oddSize, oddSizes, PIN_LIMIT, readKeyword, readSize, SPACING_METERS } from "@/features/grid/model";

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
import { dateFormatter } from "@/platform/i18n/dates";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("grid")) } };
}

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const LIST_CHIPS = 30;


function fill(model: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, String(value)), model);
}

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
  const runTexts = Object.fromEntries(
    (["keyword", "size", "sizeValue", "spacing", "credits", "cost", "balance", "run", "runPins", "runPin", "running", "done", "repeated", "errBalance", "errNoAccess", "errApi", "errNotFound", "errOtherProfile", "errNoLocation", "errInvalid", "errNoProfile", "errBusy", "errCenterFar", "topUp", "levelTitle"] as const).map((k) => [k, k === "balance" ? t("balance", { balance }) : k === "errCenterFar" ? fill(texts.errCenterFar, { km: CENTER_REACH_KM }) : texts[k]]),
  ) as RunTexts;
  const sizes = oddSizes();
  const counts = Array.from({ length: PIN_LIMIT + 1 }, (_, n) => n);
  const levels = GRID_LEVELS.map((id): LevelOption => ({
    id,
    label: t(`levelOption.${id}`, listLevelRate(id)),
    costByCount: counts.map((n) => (n === 0 ? 0 : gridCost(id, n))),
    regularByCount: counts.map((n) => (n === 0 ? 0 : gridRegularCost(id, n))),
  }));
  const kilometers = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const spacings = SPACING_METERS.map((meters): SpacingOption => {
    const km = kilometers.format(meters / 1000);
    return { meters, km, label: fill(texts.spacingValue, { km }) };
  });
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
  const form = <RunGrid key={formKey} {...run} />;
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

  if (!leitura) {
    const noScan = fill(texts.noScan, { name: profile.name });
    return (
      <GridEmpty
        lang={lang}
        texts={texts}
        business={business}
        aviso={
          place.position ? (
            <div data-grid="no-reading">
              <GridPlan key={formKey} center={place.position} texts={planTexts} lede={noScan} name={profile.name} address={place.address} city={place.city} source={place.position.source} lang={lang} run={run} />
            </div>
          ) : (
            <section className="oml-empty" data-grid="no-reading">
              <p className="oml-p">{noScan}</p>
              <p className="oml-s" data-grid="no-map">
                {texts.planNoMap}
              </p>
              {form}
            </section>
          )
        }
      />
    );
  }

  const um = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const data = dateFormatter(lang, { dateStyle: "medium" });
  const list =
    previous.length > 1 ? (
      <nav className="oml-card gr-previous" aria-label={texts.earlier}>
        <h2 className="oml-h3">{texts.earlier}</h2>
        <ul>
          {previous.map((a) => (
            <li key={a.id}>
              <Link href={`/app/grid?leitura=${encodeURIComponent(a.id)}`} aria-current={a.id === leitura.id ? "true" : undefined}>
                {data.format(a.readAt)}
              </Link>{" "}
              <span className="oml-s">
                {a.custom || a.spacing !== DEFAULT_SPACING
                  ? fill(texts.earlierPins, { keyword: a.keyword, total: a.total, step: kilometers.format(a.spacing / 1000), average: um.format(a.nearAverage) })
                  : fill(texts.earlierItem, { keyword: a.keyword, n: a.size, average: um.format(a.nearAverage) })}
                {a.level === "ultra" ? ` · ${texts.levelUltra}` : a.level === "premium" ? ` · ${texts.levelPremium}` : ""}</span>
            </li>
          ))}
        </ul>
      </nav>
    ) : null;

  const [access, base] = await Promise.all([gridAccess(c.accountId, leitura.id), publicUrl()]);
  const share = <GridSharePanel key={leitura.id} gridId={leitura.id} initialUrl={access?.token ? gridLinks(base, access.token).page : null} pdfHref={ownerPdfPath(leitura.id)} />;

  const nextCenter = place.position ?? { ...leitura.center, source: "exact" as const };
  const samePlan = requestedSize === oddSize(leitura.tamanho);
  const next = (
    <section id="gr-next" className="oml-card gr-next" aria-labelledby="gr-next-title" data-grid="next">
      <div className="gr-who-head">
        <h2 id="gr-next-title" className="oml-h2">
          {texts.nextTitle}
        </h2>
        <p className="oml-s">{texts.nextLede}</p>
      </div>
      <GridPlan
        key={formKey}
        center={nextCenter}
        texts={planTexts}
        name={profile.name}
        address={place.address}
        city={place.city}
        source={nextCenter.source}
        lang={lang}
        pins={samePlan ? leitura.pins : null}
        gridCenter={leitura.gridCenter}
        run={run}
      />
    </section>
  );
  const jump = (
    <a className="oml-btn2" href="#gr-next" data-grid="run-again">
      {texts.runAgain}
    </a>
  );

  return <GridScreen lang={lang} texts={texts} vista={readingView({ nome: profile.name, leitura })} form={jump} previous={list} tracking={tracking} share={share} business={business} next={next} />;
}

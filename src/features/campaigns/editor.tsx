import "server-only";

import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { isBillingOn } from "@/features/billing/mode";
import { DEFAULT_LEVEL, DEFAULT_SIZE, DEFAULT_SPACING, GRID_LEVELS, gridCost, gridRegularCost, listLevelRate, oddSizes, PIN_LIMIT, SPACING_METERS } from "@/features/grid/model";
import { PLAN_TEXT_KEYS, type PlanTexts } from "@/features/grid/plan";
import type { LevelOption, SpacingOption } from "@/features/grid/shape-controls";
import { previewPlace } from "@/features/grid/store";
import { searchLanguage } from "@/features/grid/scan";
import { suggestConfig } from "@/features/keyword-suggestions/config";
import { can, sees } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import { db } from "@/platform/db/db";
import { PageHeader } from "@/ui/app/page-header";

import { CampaignForm } from "./campaign-form";
import type { CampaignFormTexts, CampaignFormValue } from "./campaign-form-setup";
import { hourLabel, weekdayNames } from "./campaigns-screen";
import { DEFAULT_HOUR, DEFAULT_TIME_ZONE, DEFAULT_WEEKDAY, runsPerMonth } from "./model";
import { readCampaign } from "./store";

import "@/features/grid/grid.css";
import "@/features/keyword-suggestions/suggestions.css";
import "./campaigns.css";

const FORM_ERRORS = ["keywords", "too_many_keywords", "shape", "level", "frequency", "weekday", "hour", "time_zone", "language", "center", "center_too_far", "sessao", "papel", "sem_perfil", "nao_achou", "falhou"] as const;

function fill(model: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, String(value)), model);
}

export async function CampaignEditor({ id, keyword, size, keywords: listKeywords }: { id?: string; keyword?: string; size?: number; keywords?: readonly string[] }) {
  const scope = await currentScope();
  const [t, grid, locale] = await Promise.all([getTranslations("app.campaigns"), getTranslations("app.grid"), getLocale()]);
  const title = id ? t("editTitle") : t("newTitle");
  const back = (
    <Link className="oml-btn2" href="/app/campaigns">
      {t("back")}
    </Link>
  );
  if (!scope || !can(scope.papel, "gerirConta")) {
    return (
      <div className="oml-page cp">
        <PageHeader title={title} />
        <section className="oml-empty">
          <p className="oml-p">{t("ownerOnly")}</p>
          {back}
        </section>
      </div>
    );
  }
  const [profiles, balance, campaign] = await Promise.all([
    db.googleProfile.findMany({ where: { accountId: scope.accountId, active: true }, orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }], select: { id: true, name: true, city: true } }),
    db.creditBalance.findUnique({ where: { accountId: scope.accountId }, select: { balance: true } }),
    id ? readCampaign(scope.accountId, id) : null,
  ]);
  const visible = profiles.filter((p) => sees(scope.perfis, p.id));
  if ((id && (!campaign || !sees(scope.perfis, campaign.profileId))) || visible.length === 0) {
    return (
      <div className="oml-page cp">
        <PageHeader title={title} />
        <section className="oml-empty">
          <p className="oml-p">{visible.length === 0 ? t("noBusiness") : t("notFound")}</p>
          {visible.length === 0 ? (
            <Link className="oml-btn" href="/app/profile">
              {t("connect")}
            </Link>
          ) : (
            back
          )}
        </section>
      </div>
    );
  }
  const initial: CampaignFormValue = campaign
    ? {
        id: campaign.id,
        profileId: visible.some((p) => p.id === campaign.profileId) ? campaign.profileId : visible[0]!.id,
        keywords: campaign.keywords,
        size: campaign.shape.size,
        spacing: campaign.shape.spacing,
        pins: campaign.shape.pins,
        level: campaign.shape.level,
        center: campaign.center,
        frequency: campaign.schedule.frequency,
        weekday: campaign.schedule.weekday,
        hour: campaign.schedule.hour,
        timeZone: campaign.schedule.timeZone,
        language: campaign.language,
      }
    : {
        profileId: visible[0]!.id,
        keywords: listKeywords?.length ? [...listKeywords] : keyword ? [keyword] : [],
        size: size ?? DEFAULT_SIZE,
        spacing: DEFAULT_SPACING,
        pins: null,
        level: DEFAULT_LEVEL,
        center: null,
        frequency: "weekly",
        weekday: DEFAULT_WEEKDAY,
        hour: DEFAULT_HOUR,
        timeZone: DEFAULT_TIME_ZONE,
        language: searchLanguage(locale),
      };
  const [place, suggest] = await Promise.all([previewPlace(scope.accountId, initial.profileId), suggestConfig(scope.accountId, initial.profileId)]);
  const gridText = (key: string) => String(grid.raw(key));
  const planTexts = Object.fromEntries(PLAN_TEXT_KEYS.map((key) => [key, gridText(key)])) as PlanTexts;
  const counts = Array.from({ length: PIN_LIMIT + 1 }, (_, n) => n);
  const levels = GRID_LEVELS.map((level): LevelOption => ({
    id: level,
    label: grid(`levelOption.${level}`, listLevelRate(level)),
    costByCount: counts.map((n) => (n === 0 ? 0 : gridCost(level, n))),
    regularByCount: counts.map((n) => (n === 0 ? 0 : gridRegularCost(level, n))),
  }));
  const kilometers = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const spacings = SPACING_METERS.map((meters): SpacingOption => {
    const km = kilometers.format(meters / 1000);
    return { meters, km, label: fill(gridText("spacingValue"), { km }) };
  });
  const texts: CampaignFormTexts = {
    business: t("business"),
    keywords: t("keywords"),
    keywordsHint: t("keywordsHint"),
    keywordsCount: String(t.raw("keywordsCount")),
    shapeTitle: t("shapeTitle"),
    size: gridText("size"),
    sizeValue: gridText("sizeValue"),
    spacing: gridText("spacing"),
    levelTitle: gridText("levelTitle"),
    scheduleTitle: t("scheduleTitle"),
    frequency: t("frequency"),
    weekday: t("weekday"),
    hour: t("hour"),
    timeZoneHint: t("timeZoneHint", { zone: initial.timeZone }),
    runNow: t("runNow"),
    runNowHint: t(isBillingOn() ? "runNowHint" : "runNowHintFree"),
    costPerRun: String(t.raw("costPerRun")),
    costPerMonth: String(t.raw("costPerMonth")),
    costRegular: String(t.raw("costRegular")),
    balance: t("balance", { balance: balance?.balance ?? 0 }),
    save: id ? t("saveChanges") : t("create"),
    saving: t("saving"),
    cancel: t("cancel"),
    noMap: gridText("planNoMap"),
    loadingMap: t("loadingMap"),
    errors: Object.fromEntries(FORM_ERRORS.map((code) => [code, t(`error.${code}`)])),
    frequencies: { weekly: t("frequencyOption.weekly"), biweekly: t("frequencyOption.biweekly"), monthly: t("frequencyOption.monthly") },
    weekdays: weekdayNames(locale),
  };
  return (
    <div className="oml-page gr cp" data-campaigns={id ? "edit" : "new"}>
      <PageHeader title={title} lede={t("formLede")} />
      <CampaignForm
        t={texts}
        planTexts={planTexts}
        initial={initial}
        profiles={visible}
        place={place}
        sizes={oddSizes()}
        spacings={spacings}
        levels={levels}
        runsPerMonth={{ weekly: runsPerMonth("weekly"), biweekly: runsPerMonth("biweekly"), monthly: runsPerMonth("monthly") }}
        balance={texts.balance}
        hours={Array.from({ length: 24 }, (_, hour) => hourLabel(hour, locale))}
        lang={locale}
        suggest={suggest}
      />
    </div>
  );
}

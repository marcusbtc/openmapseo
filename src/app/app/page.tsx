import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { Grid3X3 } from "lucide-react";

import type { Translate } from "@/features/health/types";
import { screenTitle } from "@/demo/health";

import { getAppSession } from "@/platform/auth/app-session";
import { context } from "@/platform/app-context";
import { readHome } from "@/features/home/data";
import { GetStarted } from "@/features/home/get-started";
import { HealthCard } from "@/features/home/health-card";
import { aggregateHealth, readOrder, buildWaits, profilesWaiting, sortProfiles } from "@/features/home/model";
import { PlanCard } from "@/features/home/plan-card";
import { OpenProfile, type ProfileOpener } from "@/features/home/open-profile";
import { ProfilesSection } from "@/features/home/profiles-section";
import { QuickTools } from "@/features/home/quick-tools";
import { Focus, Phone, WaitingCard } from "@/features/home/waits";
import type { QuizTranslate } from "@/features/onboarding/copy";
import { readOpenPlan } from "@/features/onboarding/open-plan";
import { readOnboarding } from "@/features/onboarding/store";
import { isBillingOn } from "@/features/billing/mode";
import { hasPermission } from "@/features/team/scope";
import { PageHeader } from "@/ui/app/page-header";
import "@/features/home/home.css";
import { capitalizeFirst, dateFormatter } from "@/platform/i18n/dates";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("home")) } };
}

export const dynamic = "force-dynamic";

type Search = { perfil?: string | string[]; ordem?: string | string[] };

export default async function HomePage({ searchParams }: { searchParams: Promise<Search> }) {
  const c = await context();
  if (!c) return null;
  const [sp, s, tt, th, tl, tg, tp, locale] = await Promise.all([
    searchParams,
    getAppSession(),
    getTranslations("app.home"),
    getTranslations("app.health"),
    getTranslations("app.locais"),
    getTranslations("app.grid"),
    getTranslations("app.purchase"),
    getLocale(),
  ]);
  const t = tt as unknown as Translate;
  const itemName = (id: string) => (th as unknown as Translate)(`item.${id}`);
  const [data, onboarding, canWrite, seesAll, to] = await Promise.all([
    readHome(c.accountId),
    c.accountId ? readOnboarding(c.accountId) : null,
    hasPermission("escrever"),
    hasPermission("verTodos"),
    getTranslations("onboarding"),
  ]);
  const plan = c.accountId && onboarding && seesAll ? await readOpenPlan(c.accountId, onboarding, to as unknown as QuizTranslate) : null;

  if (!data.perfis.length) {
    const connectHref = seesAll && !onboarding?.progress.completed ? "/setup/business" : "/app/profile";
    return <GetStarted t={t} dados={data} hasAccount={!!c.accountId} admin={s.admin} connectHref={connectHref} plan={plan ? <PlanCard plan={plan} lead /> : null} />;
  }

  const id = typeof sp.perfil === "string" ? sp.perfil : null;
  const um = data.perfis.find((p) => p.id === id) ?? null;
  const scope = um ? [um] : data.perfis;
  const order = readOrder(sp.ordem);
  const billing = isBillingOn();
  const waits = buildWaits({ perfis: scope, comGoogle: data.comGoogle, saldo: data.saldo, billing });
  const health = aggregateHealth(scope);
  const opener: ProfileOpener = { activeId: data.activeId, canSwitch: canWrite };
  const active = data.perfis.find((p) => p.id === data.activeId) ?? data.perfis[0];
  const graded = scope.flatMap((p) => (p.grade ? [p.grade] : []));
  const avgRank = graded.length ? graded.reduce((sum, g) => sum + g.avgRank, 0) / graded.length : null;
  const telemetry = {
    profiles: scope.length,
    read: scope.filter((p) => p.saude !== null).length,
    grids: graded.length,
    waiting: waits.length,
    credits: billing ? data.saldo : null,
  };
  const telemetryLabels = {
    profiles: tl("kpiLocations"),
    read: t("statHealthRead"),
    grids: t("statGrids"),
    waiting: t("waitingTitle"),
    credits: tp("section"),
  };
  const top3Label = tg("top3Share");

  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const howLongAgo = (d: Date) => {
    const min = Math.round((d.getTime() - data.agora.getTime()) / 60_000);
    if (Math.abs(min) < 60) return relative.format(min, "minute");
    if (Math.abs(min) < 60 * 24) return relative.format(Math.round(min / 60), "hour");
    return relative.format(Math.round(min / (60 * 24)), "day");
  };
  const today = capitalizeFirst(dateFormatter(locale, { weekday: "long", day: "numeric", month: "long" }).format(data.agora), locale);
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const intNum = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const profilesWithWait = profilesWaiting(waits);
  const lede = !waits.length
    ? t("ledeClear")
    : profilesWithWait
      ? t("ledeWaiting", { n: waits.length, p: profilesWithWait })
      : t("ledeWaitingAccount", { n: waits.length });

  return (
    <div className="oml-page in-home">
      <PageHeader
        className="in-top"
        actionsClassName="in-top-actions"
        title={today}
        lede={lede}
      >
        {data.perfis.length > 1 ? (
          <nav className="oml-seg" aria-label={t("viewLabel")}>
            <Link href="/app" aria-current={um ? undefined : "page"}>
              {t("viewAll", { n: data.perfis.length })}
            </Link>
            <Link href={`/app?perfil=${encodeURIComponent((um ?? active).id)}`} aria-current={um ? "page" : undefined}>
              {um ? um.nome : t("viewOne")}
            </Link>
          </nav>
        ) : null}
        <OpenProfile opener={opener} profileId={um?.id ?? null} className="oml-btn2" href="/app/grid">
          <Grid3X3 size={15} strokeWidth={1.75} aria-hidden="true" />
          {t("scan")}
        </OpenProfile>
      </PageHeader>
      {plan ? <PlanCard plan={plan} /> : null}
      <Phone
        t={t}
        itemName={itemName}
        waits={waits}
        opener={opener}
        avgRank={avgRank}
        num={num}
        prontos={health ? health.prontos : null}
        total={health ? health.total : null}
      />

      <div className="in-pair">
        <Focus
          t={t}
          espera={waits[0] ?? null}
          viewedId={um?.id ?? null}
          opener={opener}
          itemName={itemName}
          telemetry={telemetry}
          telemetryLabels={telemetryLabels}
          intNum={intNum}
        />
        <HealthCard t={t} health={health} viewedId={um?.id ?? null} opener={opener} itemName={itemName} />
      </div>

      <ProfilesSection
        t={t}
        profiles={sortProfiles(data.perfis, order, locale)}
        viewedId={um?.id ?? null}
        order={order}
        top3Label={top3Label}
        num={num}
        howLongAgo={howLongAgo}
        opener={opener}
      />

      <div className="in-pair in-pair-top">
        <WaitingCard t={t} waits={waits} itemName={itemName} opener={opener} />
        <QuickTools t={t} goal={onboarding?.answers.goal ?? null} />
      </div>
    </div>
  );
}

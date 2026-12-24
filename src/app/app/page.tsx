import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { Grid3X3 } from "lucide-react";

import type { Translate } from "@/features/health/types";
import { screenTitle } from "@/demo/health";

import { getAppSession } from "@/platform/auth/app-session";
import { context } from "@/platform/app-context";
import { countHomeProfiles, readHome } from "@/features/home/data";
import { BusinessHome } from "@/features/home/business-home";
import { dayPart } from "@/features/home/dashboard-model";
import { GetStarted } from "@/features/home/get-started";
import { HealthCard } from "@/features/home/health-card";
import { aggregateHealth, readOrder, buildWaits, profilesWaiting, sortProfiles } from "@/features/home/model";
import { PlanCard } from "@/features/home/plan-card";
import { ProfilesSection } from "@/features/home/profiles-section";
import { QuickTools } from "@/features/home/quick-tools";
import { relativeTime } from "@/features/home/relative-time";
import { Focus, Phone, WaitingCard } from "@/features/home/waits";
import type { QuizTranslate } from "@/features/onboarding/copy";
import { readOpenPlan } from "@/features/onboarding/open-plan";
import { readOnboarding } from "@/features/onboarding/store";
import { isBillingOn } from "@/features/billing/mode";
import { reconnectHref } from "@/features/businesses/google-accounts-section";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { hasPermission } from "@/features/team/scope";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";
import "@/features/home/home.css";
import "@/features/home/dashboard.css";
import { dateFormatter } from "@/platform/i18n/dates";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("home")) } };
}

export const dynamic = "force-dynamic";

type Search = { business?: string | string[]; perfil?: string | string[]; ordem?: string | string[]; view?: string | string[] };

async function greetingAt(now: Date, name: string) {
  const t = await getTranslations("app.dashboard");
  const hour = Number(dateFormatter("en-US", { hour: "2-digit", hourCycle: "h23" }).format(now));
  return t(`greeting.${dayPart(hour)}`, { named: name ? "yes" : "no", name });
}

function ViewSwitch({ all, total, t }: { all: boolean; total: number; t: Translate }) {
  return (
    <nav className="oml-seg" aria-label={t("viewLabel")}>
      <Link href="/app" aria-current={all ? undefined : "page"}>
        {t("viewOne")}
      </Link>
      <Link href="/app?view=all" aria-current={all ? "page" : undefined}>
        {t("viewAll", { n: total })}
      </Link>
    </nav>
  );
}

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
  const [total, onboarding, seesAll, to] = await Promise.all([
    countHomeProfiles(c.accountId),
    c.accountId ? readOnboarding(c.accountId) : null,
    hasPermission("verTodos"),
    getTranslations("onboarding"),
  ]);
  const now = new Date();
  const greeting = await greetingAt(now, s.firstName);

  if (!c.accountId || !total) {
    const { comGoogle: googleConnected } = await readHome(c.accountId);
    return (
      <GetStarted
        greeting={greeting}
        googleConnected={googleConnected}
        hasKeyword={!!onboarding?.answers.keywords.length}
        connectHref={reconnectHref()}
        linkHref={seesAll && !onboarding?.progress.completed ? "/setup/business" : "/app/profile"}
      />
    );
  }

  const screen = await businessScreen("/app", sp, sp.business ?? sp.perfil);
  if (screen.notice) return screen.notice;
  const plan = onboarding && seesAll ? await readOpenPlan(c.accountId, onboarding, to as unknown as QuizTranslate) : null;
  const billing = isBillingOn();
  const allProfiles = sp.view === "all" || !screen.business;
  const viewSwitch = total > 1 ? <ViewSwitch all={allProfiles} total={total} t={t} /> : null;

  if (!allProfiles && screen.business) {
    return (
      <BusinessHome
        accountId={c.accountId}
        business={screen.business}
        greeting={greeting}
        actions={
          <>
            <BusinessSelect />
            {viewSwitch}
          </>
        }
        plan={plan ? <PlanCard plan={plan} /> : null}
        now={now}
      />
    );
  }

  const data = await readHome(c.accountId);
  const order = readOrder(sp.ordem);
  const waits = buildWaits({ perfis: data.perfis, comGoogle: data.comGoogle, saldo: data.saldo, billing });
  const health = aggregateHealth(data.perfis);
  const graded = data.perfis.flatMap((p) => (p.grade ? [p.grade] : []));
  const avgRank = graded.length ? graded.reduce((sum, g) => sum + g.avgRank, 0) / graded.length : null;
  const telemetry = {
    profiles: data.perfis.length,
    read: data.perfis.filter((p) => p.saude !== null).length,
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
      <PageHeader className="in-top" title={greeting} lede={lede}>
        {viewSwitch}
        <Link className="oml-btn2" href="/app/grid">
          <Grid3X3 size={15} strokeWidth={1.75} aria-hidden="true" />
          {t("scan")}
        </Link>
      </PageHeader>
      {plan ? <PlanCard plan={plan} /> : null}
      <Phone
        t={t}
        itemName={itemName}
        waits={waits}
        avgRank={avgRank}
        num={num}
        prontos={health ? health.prontos : null}
        total={health ? health.total : null}
      />

      <div className="in-pair">
        <Focus
          t={t}
          espera={waits[0] ?? null}
          viewedId={null}
          itemName={itemName}
          telemetry={telemetry}
          telemetryLabels={telemetryLabels}
          intNum={intNum}
        />
        <HealthCard t={t} health={health} viewedId={null} itemName={itemName} />
      </div>

      <ProfilesSection
        t={t}
        profiles={sortProfiles(data.perfis, order, locale)}
        order={order}
        top3Label={top3Label}
        num={num}
        howLongAgo={relativeTime(locale, now)}
      />

      <div className="in-pair in-pair-top">
        <WaitingCard t={t} waits={waits} itemName={itemName} />
        <QuickTools t={t} goal={onboarding?.answers.goal ?? null} />
      </div>
    </div>
  );
}

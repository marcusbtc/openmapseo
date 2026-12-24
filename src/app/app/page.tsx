import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";

import { getAppSession } from "@/platform/auth/app-session";
import { context } from "@/platform/app-context";
import { AllProfiles } from "@/features/home/all-profiles";
import { countHomeProfiles, readHome } from "@/features/home/data";
import { BusinessHome } from "@/features/home/business-home";
import { dayPart } from "@/features/home/dashboard-model";
import { GetStarted } from "@/features/home/get-started";
import { PlanCard } from "@/features/home/plan-card";
import type { QuizTranslate } from "@/features/onboarding/copy";
import { readOpenPlan } from "@/features/onboarding/open-plan";
import { readOnboarding } from "@/features/onboarding/store";
import { reconnectHref } from "@/features/businesses/google-accounts-section";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { hasPermission } from "@/features/team/scope";
import Link from "@/ui/app/link";
import "@/features/home/home.css";
import "@/features/home/dashboard.css";
import "@/features/clients/clients.css";
import "@/features/home/all-profiles.css";
import { dateFormatter } from "@/platform/i18n/dates";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("home")) } };
}

export const dynamic = "force-dynamic";

type Search = { business?: string | string[]; perfil?: string | string[]; view?: string | string[] };

async function greetingAt(now: Date, name: string) {
  const t = await getTranslations("app.dashboard");
  const hour = Number(dateFormatter("en-US", { hour: "2-digit", hourCycle: "h23" }).format(now));
  return t(`greeting.${dayPart(hour)}`, { named: name ? "yes" : "no", name });
}

type T = Awaited<ReturnType<typeof getTranslations<"app.home">>>;

function ViewSwitch({ all, total, t }: { all: boolean; total: number; t: T }) {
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
  const [sp, s, t] = await Promise.all([searchParams, getAppSession(), getTranslations("app.home")]);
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
  const allProfiles = sp.view === "all" || !screen.business;
  const viewSwitch = total > 1 ? <ViewSwitch all={allProfiles} total={total} t={t} /> : null;

  if (!allProfiles && screen.business) {
    const plan = onboarding && seesAll ? await readOpenPlan(c.accountId, onboarding, to as unknown as QuizTranslate) : null;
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

  return <AllProfiles accountId={c.accountId} greeting={greeting} viewSwitch={viewSwitch} />;
}

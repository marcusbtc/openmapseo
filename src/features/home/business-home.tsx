import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { reconnectHref } from "@/features/businesses/google-accounts-section";
import { spendsCredits } from "@/features/gbp/balance";
import { hasPermission } from "@/features/team/scope";
import { canSchedule } from "@/features/tracking/schedule-right";
import { PageHeader } from "@/ui/app/page-header";

import { BusinessDashboard, firstReadingCost } from "./dashboard";
import { readDashboard, type Dashboard, type DashboardBusiness } from "./dashboard-data";
import { buildSteps, mapChange } from "./dashboard-model";
import { readAccountHome } from "./data";

function ledeOf(dashboard: Dashboard, connected: boolean) {
  if (dashboard.firstReading) return connected ? "ledeConnectedUnread" : "ledeUnread";
  if (!connected) return "ledeDisconnected";
  const change = mapChange(dashboard.maps[0]!);
  if (!change) return "ledeFirstRead";
  if (!change.points) return "ledeSame";
  return change.points > 0 ? "ledeUp" : "ledeDown";
}

export type BusinessHomeProps = { accountId: string; business: DashboardBusiness; greeting: string; actions: ReactNode; plan: ReactNode; now: Date };

export async function BusinessHome({ accountId, business, greeting, actions, plan, now }: BusinessHomeProps) {
  const [t, home, dashboard, write, schedule] = await Promise.all([
    getTranslations("app.dashboard"),
    readAccountHome(accountId, { id: { in: [business.id] } }),
    readDashboard(accountId, business),
    hasPermission("escrever"),
    canSchedule(),
  ]);
  const profile = home.profiles[0];
  if (!profile) return null;
  const connected = home.comGoogle && business.googleLocation !== null;
  const connectHref = connected ? null : home.comGoogle ? "/app/connections/businesses" : reconnectHref();
  const mapAsksForCredits = dashboard.firstReading !== null && home.saldo < firstReadingCost();
  const steps = buildSteps({ reviews: dashboard.reviews, health: profile.saude, needsCredits: spendsCredits() && home.saldo <= 0 && !mapAsksForCredits });
  return (
    <div className="oml-page in-home">
      <PageHeader className="oml-head-plain" title={greeting} lede={t(ledeOf(dashboard, connected), { name: profile.nome })}>
        {actions}
      </PageHeader>
      <BusinessDashboard profile={profile} dashboard={dashboard} steps={steps} connectHref={connectHref} balance={home.saldo} rights={{ write, schedule }} now={now} />
      {plan}
    </div>
  );
}

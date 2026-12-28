import { screenTitle } from "@/demo/health";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/ui/app/page-header";
import { AccountApiContent } from "@/features/account-api/content";
import { readNotice } from "@/features/connections/connect-route";

import { ConnectionsContent } from "@/features/connections/content";
import { DataFeedContent } from "@/features/data-feed/content";
import { ConnectedAgents } from "@/features/mcp-auth/agents";

import { context } from "@/platform/app-context";

import "@/ui/styles/settings.css";
import "@/features/businesses/google-accounts.css";
import "@/features/connections/connections.css";
import { routeGuard } from "@/features/team/guard";

function ConnectionTabs({ api, aria, google, mcp }: { api: boolean; aria: string; google: string; mcp: string }) {
  return (
    <nav className="oml-seg cn-tabs" aria-label={aria}>
      <Link href="/app/connections" aria-current={!api ? "page" : undefined} scroll={false}>
        {google}
      </Link>
      <Link href="/app/connections?tab=api" aria-current={api ? "page" : undefined} scroll={false}>
        {mcp}
      </Link>
    </nav>
  );
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("connections")) } };
}

export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<{ tab?: string; aba?: string; r?: string }> }) {
  const lockout = await routeGuard("/app/connections");
  if (lockout) return lockout;
  const c = await context();
  if (!c) return null;
  const sp = await searchParams;
  const api = (sp.tab ?? sp.aba) === "api";
  const notice = readNotice(sp.r);
  const t = await getTranslations("app.telas.connections");
  const tabs = { aria: t("aria"), google: t("tabGoogle"), mcp: t("tabApi") };
  if (api) {
    return (
      <div className="oml-page oml-settings">
        <PageHeader title={t("title")} lede={t("ledeApi")} />
        <ConnectionTabs api {...tabs} />
        <AccountApiContent accountId={c.accountId}>
          <ConnectedAgents accountId={c.accountId} />
        </AccountApiContent>
        <DataFeedContent accountId={c.accountId} />
      </div>
    );
  }
  return (
    <div className="oml-page oml-settings">
      <PageHeader title={t("title")} lede={t("lede")} />
      <ConnectionTabs api={false} {...tabs} />
      <ConnectionsContent accountId={c.accountId} notice={notice} />
    </div>
  );
}

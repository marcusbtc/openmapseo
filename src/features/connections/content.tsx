import { getLocale, getTranslations } from "next-intl/server";

import { ConnectionsPanel } from "@/features/connections/panel";
import { auth } from "@/platform/auth/auth";
import { listConnections } from "@/features/connections/accounts";
import { networksWithOAuth } from "@/features/connections/oauth";
import type { ConnectionNotice } from "@/features/connections/connect-route";
import { nowMs } from "@/platform/app-context";
import { connectNetworkAction, disconnectNetworkAction, testNetworkAction } from "@/features/connections/network-actions";
import { GoogleAccountsSection } from "@/features/businesses/google-accounts-section";
import { BUSINESS_LIST_HREF } from "@/features/businesses/not-in-use";
import { readAccountStatus } from "@/platform/google-business/account-status-store";

const ACTIONS = {
  connectNetwork: connectNetworkAction,
  disconnectNetwork: disconnectNetworkAction,
  testNetwork: testNetworkAction,
};

async function EmptyConnections() {
  const t = await getTranslations("app.telas.connections");
  return (
    <div className="oml-empty">
      <p className="oml-p">{t("emptyBody")}</p>
    </div>
  );
}

export async function ConnectionsContent({ accountId, notice }: { accountId: string | null; notice: ConnectionNotice | null }) {
  if (!accountId) return <EmptyConnections />;
  const [session, connections, locale] = await Promise.all([auth(), listConnections(accountId), getLocale()]);
  const role = session?.user?.role;
  const canEdit = role === "CLIENT_ADMIN" || role === "SUPER_ADMIN";
  const google = connections.find((c) => c.network === "GOOGLE_BUSINESS") ?? null;
  const view = google ? await readAccountStatus(accountId) : null;
  return (
    <>
      <ConnectionsPanel connections={connections} canEdit={canEdit} now={nowMs()} oauth={{ networks: networksWithOAuth() }} notice={notice} actions={ACTIONS} />
      {google && view ? (
        <GoogleAccountsSection view={view} locale={locale} canEdit={canEdit} expired={!google.verifiedAt} listHref={BUSINESS_LIST_HREF} showNotInUse={false} />
      ) : null}
    </>
  );
}

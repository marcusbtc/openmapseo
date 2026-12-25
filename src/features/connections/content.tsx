import { getLocale, getTranslations } from "next-intl/server";

import { refreshStaleBusinessesAction, updateBusinessesAction } from "@/features/businesses/actions";
import { accountsCardData } from "@/features/businesses/google-accounts-section";
import { listConnections } from "@/features/connections/accounts";
import type { ConnectionNotice } from "@/features/connections/connect-route";
import { hubAccounts } from "@/features/connections/hub";
import { connectNetworkAction, disconnectNetworkAction, testNetworkAction } from "@/features/connections/network-actions";
import { networksWithOAuth } from "@/platform/google-connection/oauth";
import { OtherConnections } from "@/features/connections/other-connections";
import { ConnectionsPanel } from "@/features/connections/panel";
import { nowMs } from "@/platform/app-context";
import { auth } from "@/platform/auth/auth";
import { readAccountStatus } from "@/platform/google-business/account-status-store";
import { readList } from "@/features/businesses/locations-store";

import "./connections.css";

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
  const connection = connections.find((c) => c.network === "GOOGLE_BUSINESS") ?? null;
  const [view, list] = connection ? await Promise.all([readAccountStatus(accountId), readList(accountId)]) : [null, null];
  return (
    <ConnectionsPanel
      connection={connection}
      google={view && accountsCardData(view, locale)}
      accounts={hubAccounts(view?.accounts ?? [], list?.locations ?? [])}
      list={{ stale: canEdit && !!connection?.verifiedAt && !!view?.stale, refresh: updateBusinessesAction, refreshStale: refreshStaleBusinessesAction }}
      canEdit={canEdit}
      now={nowMs()}
      oauth={networksWithOAuth().includes("GOOGLE_BUSINESS")}
      notice={notice}
      actions={ACTIONS}
    >
      <OtherConnections accountId={accountId} />
    </ConnectionsPanel>
  );
}

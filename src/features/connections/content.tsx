import { getTranslations } from "next-intl/server";

import { ConnectionsPanel } from "@/features/connections/panel";
import { auth } from "@/platform/auth/auth";
import { listConnections } from "@/features/connections/accounts";
import { networksWithOAuth } from "@/features/connections/oauth";
import type { ConnectionNotice } from "@/features/connections/connect-route";
import { nowMs } from "@/platform/app-context";
import { connectNetworkAction, disconnectNetworkAction, testNetworkAction } from "@/features/connections/network-actions";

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
  const role = (await auth())?.user?.role;
  const connections = await listConnections(accountId);
  return (
    <ConnectionsPanel
      connections={connections}
      canEdit={role === "CLIENT_ADMIN" || role === "SUPER_ADMIN"}
      now={nowMs()}
      oauth={{ networks: networksWithOAuth() }}
      notice={notice}
      actions={ACTIONS}
    />
  );
}

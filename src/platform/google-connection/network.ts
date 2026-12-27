export const CONNECTABLE_NETWORKS = ["GOOGLE_BUSINESS"] as const;

export type ConnectableNetwork = (typeof CONNECTABLE_NETWORKS)[number];

export function isConnectableNetwork(value: unknown): value is ConnectableNetwork {
  return typeof value === "string" && (CONNECTABLE_NETWORKS as readonly string[]).includes(value);
}

export const NETWORK_LABELS: Readonly<Record<ConnectableNetwork, string>> = { GOOGLE_BUSINESS: "Google Business Profile" };

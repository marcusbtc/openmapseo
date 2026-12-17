import { TranslatableError, type Values } from "@/platform/i18n/error";
import type { BusinessList } from "@/platform/google-business/locations-api";
import { NETWORK_LABELS, type ConnectableNetwork } from "@/features/connections/catalog";

export type ConnectionFailure =
  | "invalidToken"
  | "expiredToken"
  | "forbidden"
  | "notFound"
  | "rateLimited"
  | "badInput"
  | "unavailable";

export class ConnectionError extends TranslatableError {
  readonly network: ConnectableNetwork;
  readonly failure: ConnectionFailure;
  constructor(network: ConnectableNetwork, failure: ConnectionFailure, messageKey: string, values: Values = {}) {
    super("servidor.redes", messageKey, values, `${NETWORK_LABELS[network]}: `);
    this.name = "ConnectionError";
    this.network = network;
    this.failure = failure;
  }
}

export function isTokenFailure(error: unknown): boolean {
  return error instanceof ConnectionError && (error.failure === "invalidToken" || error.failure === "expiredToken");
}

type ExternalAccount = {
  id: string;
  name: string;
  expiresAt: Date | null;
};

export type ConnectionCheck =
  | { ok: true; account: ExternalAccount; reason: null; businesses?: BusinessList }
  | { ok: false; account: null; reason: string };

export type Connection = {
  token: string;
  refreshToken: string | null;
  externalAccountId: string;
};

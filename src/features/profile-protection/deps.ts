import "server-only";

import { withConnection } from "@/platform/google-connection/connection";
import { ConnectionError, isTokenFailure } from "@/platform/google-connection/types";
import type { ProtectionNotice } from "@/features/alerts/service";
import { LocationFieldsError, locationFieldsClient, type LocationFieldsClient, type LocationFieldsErrorCode } from "@/platform/google-business/location-fields-api";

export const NETWORK = "GOOGLE_BUSINESS" as const;

export type GoogleRunner = <T>(accountId: string, location: string, run: (client: LocationFieldsClient) => Promise<T>) => Promise<T>;

export type ProtectionDeps = {
  now: () => Date;
  google: GoogleRunner;
  notify: (accountId: string, notices: ProtectionNotice[]) => Promise<void>;
};

const droppedOnGoogle = (e: unknown) => isTokenFailure(e) || (e instanceof LocationFieldsError && e.code === "token");

export function liveDeps(): ProtectionDeps {
  return {
    now: () => new Date(),
    google: (accountId, location, run) => withConnection(accountId, NETWORK, (con) => run(locationFieldsClient({ token: con.token, location })), droppedOnGoogle),
    async notify(accountId, notices) {
      const { alertProtection } = await import("@/features/alerts/service");
      await alertProtection(accountId, notices);
    },
  };
}

export type GoogleProblemCode = LocationFieldsErrorCode;
export type GoogleProblem = { code: GoogleProblemCode; detail: string | null };

export function problemOf(e: unknown): GoogleProblem {
  if (e instanceof LocationFieldsError) return { code: e.code, detail: e.detail };
  if (isTokenFailure(e) || e instanceof ConnectionError) return { code: "token", detail: null };
  return { code: "indisponivel", detail: null };
}

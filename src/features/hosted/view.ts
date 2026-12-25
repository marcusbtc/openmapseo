import "server-only";

import { freshHostedState, numbersAreOld } from "@/platform/hosted/account";
import { hostedAddress, hostedOffered } from "@/platform/hosted/address";
import { readConnection } from "@/platform/hosted/connection";
import { SERVES_INSTALLS } from "@/platform/hosted/role";
import { mayReturnTo } from "@/platform/hosted/sign-in";
import type { HostedState } from "@/platform/hosted/state";

import { ownServices, type OwnServices } from "./connect";
import { installAddress, returnAddress } from "./sign-in-route";

export type HostedView = Pick<HostedState, "account" | "balance" | "services" | "readAt"> & {
  link: HostedState["link"] | "unavailable";
  address: string;
  byKey: boolean;
  canReturn: boolean;
  answered: boolean;
  own: OwnServices;
};

export async function readHostedView(servesInstalls = SERVES_INSTALLS): Promise<HostedView | null> {
  if (servesInstalls) return null;
  const [state, stored, own, address] = await Promise.all([freshHostedState(), readConnection(), ownServices(), installAddress()]);
  return {
    link: hostedOffered() ? state.link : "unavailable",
    account: state.account,
    balance: state.balance,
    services: state.services,
    readAt: state.readAt,
    address: hostedAddress(),
    byKey: stored?.connection.kind === "key",
    canReturn: mayReturnTo(returnAddress(address)),
    answered: !numbersAreOld(state),
    own,
  };
}

import "server-only";

import { lookup as dnsLookup } from "node:dns/promises";
import type { LookupFunction } from "node:net";

import { resolvePublic, type Lookup } from "./address";

const ATTEMPT_TIMEOUT_MS = 2_000;

export class RefusedAddress extends Error {
  constructor(readonly code: "private" | "dns") {
    super(`refused address: ${code}`);
  }
}

export const systemLookup: Lookup = async (host) => (await dnsLookup(host, { all: true, verbatim: true })).map(({ address, family }) => ({ address, family }));

export function guardedConnection(lookup: Lookup = systemLookup): { lookup: LookupFunction; autoSelectFamilyAttemptTimeout: number } {
  return {
    autoSelectFamilyAttemptTimeout: ATTEMPT_TIMEOUT_MS,
    lookup(host, options, callback) {
      void resolvePublic(host, lookup).then((answers) => {
        if (!answers.ok) return callback(new RefusedAddress(answers.code), "");
        if (options.all) return callback(null, answers.addresses);
        const [{ address, family }] = answers.addresses;
        return callback(null, address, family);
      });
    },
  };
}

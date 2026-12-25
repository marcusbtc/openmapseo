import assert from "node:assert/strict";
import type { LookupAddress, LookupOptions } from "node:dns";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import type { Lookup } from "./address";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { guardedConnection, RefusedAddress } = await import("./connection");

const PUBLIC = [
  { address: "2606:2800:220:1::1", family: 6 },
  { address: "93.184.216.34", family: 4 },
];

type Handed = { error: Error | null; address: string | LookupAddress[]; family?: number };

function handed(lookup: Lookup, options: LookupOptions): Promise<Handed> {
  return new Promise((resolve) => guardedConnection(lookup).lookup("site.example", options, (error, address, family) => resolve({ error, address, family })));
}

describe("connection to an address outside the server", () => {
  it("hands the socket only the addresses that were checked", async () => {
    const lookup = async () => PUBLIC;
    assert.deepEqual(await handed(lookup, { all: true }), { error: null, address: PUBLIC, family: undefined });
    assert.deepEqual(await handed(lookup, {}), { error: null, address: "2606:2800:220:1::1", family: 6 });
  });

  it("hands over nothing when one of them is private or the host does not resolve", async () => {
    const refused = async (lookup: Lookup) => {
      const { error, address } = await handed(lookup, { all: true });
      assert.ok(error instanceof RefusedAddress);
      assert.equal(address, "");
      return error.code;
    };
    assert.equal(await refused(async () => [...PUBLIC, { address: "10.0.0.5", family: 4 }]), "private");
    assert.equal(await refused(async () => [{ address: "64:ff9b::7f00:1", family: 6 }]), "private");
    assert.equal(await refused(async () => []), "dns");
    assert.equal(
      await refused(async () => {
        throw new Error("ENOTFOUND");
      }),
      "dns",
    );
  });
});

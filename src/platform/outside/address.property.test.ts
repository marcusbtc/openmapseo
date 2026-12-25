import assert from "node:assert/strict";
import { describe, it } from "node:test";

import * as fc from "fast-check";

import { checkOutsideUrl, isBlockedIp } from "./address";

type V4 = readonly [number, number, number, number];

const PRIVATE: ReadonlyArray<readonly [V4, number]> = [[[10, 0, 0, 0], 8], [[127, 0, 0, 0], 8], [[169, 254, 0, 0], 16], [[172, 16, 0, 0], 12], [[192, 168, 0, 0], 16], [[100, 64, 0, 0], 10], [[0, 0, 0, 0], 8]];

const octet = fc.nat(255);
const anyV4: fc.Arbitrary<V4> = fc.tuple(octet, octet, octet, octet);
const numberOf = ([a, b, c, d]: V4) => ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
const v4Of = (value: number): V4 => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
const privateV4: fc.Arbitrary<V4> = fc.constantFrom(...PRIVATE).chain(([network, bits]) => fc.nat(2 ** (32 - bits) - 1).map((host) => v4Of(numberOf(network) + host)));
const address = fc.oneof(anyV4, privateV4);

const dotted = (ip: V4) => ip.join(".");
const groups = ([a, b, c, d]: V4) => `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
const insideV6 = (ip: V4) => [`::ffff:${dotted(ip)}`, `::ffff:${groups(ip)}`, `64:ff9b::${dotted(ip)}`, `64:ff9b::${groups(ip)}`, `2002:${groups(ip)}::1`];
const otherNumbers = (ip: V4) => [String(numberOf(ip)), `0x${numberOf(ip).toString(16)}`, ip.map((part) => `0${part.toString(8)}`).join("."), ip.map((part) => `0x${part.toString(16)}`).join(".")];

describe("the guard for outside addresses", () => {
  it("refuses every address of a private network, in each way to write it", () =>
    fc.assert(
      fc.property(privateV4, (ip) => {
        for (const written of [dotted(ip), ...insideV6(ip)]) assert.equal(isBlockedIp(written), true, written);
        for (const host of [dotted(ip), ...otherNumbers(ip), ...insideV6(ip).map((written) => `[${written}]`)]) assert.deepEqual(checkOutsideUrl(`http://${host}/`), { ok: false, code: "private" }, host);
      }),
      { numRuns: 1000, examples: [[[10, 0, 0, 0]]] },
    ));

  it("answers the same for an IPv4 address and for the IPv6 addresses that lead to it", () =>
    fc.assert(
      fc.property(address, (ip) => {
        for (const written of insideV6(ip)) assert.equal(isBlockedIp(written), isBlockedIp(dotted(ip)), written);
      }),
      { numRuns: 1000, examples: [[[10, 0, 0, 0]]] },
    ));
});

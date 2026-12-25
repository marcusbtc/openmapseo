import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import * as fc from "fast-check";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

import type { BusinessList } from "@/platform/google-business/locations-api";

const { db } = await import("@/platform/db/db");
const { refreshList } = await import("./locations-refresh");

const NOW = Date.UTC(2026, 11, 23, 12);
const WAIT = 90_000;
const NOTHING: BusinessList = { accounts: [], total: 0, calls: 1, invitations: [], invitationsReadFor: [] };

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

const pause = fc.constantFrom(0, 1, WAIT - 1, WAIT + 1);
const moments = fc.array(fc.record({ pause, requests: fc.integer({ min: 1, max: 3 }) }), { minLength: 1, maxLength: 5 });

describe("the list of businesses asked from Google", () => {
  it("is read once for requests that arrive together, and never twice in 90 seconds", () =>
    fc.assert(
      fc.property(moments, async (visits) => {
        const { id: accountId } = await db.account.create({ data: { name: "Agency" } });
        await db.connectedAccount.create({ data: { accountId, network: "GOOGLE_BUSINESS", encryptedToken: "sealed", externalAccountId: "accounts/1", displayName: "Agency", validatedAt: new Date(NOW) } });
        const reads: number[] = [];
        let now = NOW;
        for (const { pause: passed, requests } of visits) {
          now += passed;
          const at = now;
          const read = async () => {
            reads.push(at);
            return { list: NOTHING, email: null };
          };
          await Promise.all(Array.from({ length: requests }, () => refreshList(accountId, at, read)));
        }
        assert.ok(reads.length > 0);
        for (const [index, at] of reads.slice(1).entries()) assert.ok(at - reads[index]! >= WAIT, `two reads ${at - reads[index]!} ms apart`);
      }),
      { examples: [[[{ pause: 0, requests: 2 }]]] },
    ));
});

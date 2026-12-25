import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { nextStep, type InviteRow, type MemberView } from "./view";

const analyst = (clientIds: string[]): MemberView => ({ id: "m", name: "Theo", email: "theo@example.com", photo: null, role: "analista", clientIds, keyCount: 0 });
const invite = (expired: boolean): InviteRow => ({ id: "i", email: "noor@example.com", role: "leitor", clientIds: [], expired, until: "" });
const clients = [{ id: "a", name: "Bakery", city: null }];

describe("next step of the team", () => {
  it("puts a person who sees no active client before an expired invitation", () => {
    assert.equal(nextStep([analyst(["gone"])], [invite(true)], clients)?.kind, "noClients");
    assert.equal(nextStep([analyst(["a"])], [invite(true)], clients)?.kind, "expired");
  });

  it("does not ask to assign clients when the account has none", () => {
    assert.equal(nextStep([analyst([])], [], []), null);
  });

  it("only counts the invitations when they are all still valid", () => {
    assert.deepEqual(nextStep([], [invite(false), invite(false)], clients), { kind: "waiting", count: 2 });
  });
});

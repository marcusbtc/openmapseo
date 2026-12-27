import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { accessMap, type MapMember } from "./access-map";
import type { TeamRole } from "@/platform/auth/roles";

const member = (id: string, role: TeamRole, clientIds: string[] = []): MapMember => ({ id, name: id, photo: null, role, clientIds });
const client = (id: string) => ({ id, name: id, city: null });

describe("team access map", () => {
  it("joins owners and managers in one row that reaches every client", () => {
    const map = accessMap([member("olivia", "dono"), member("mateo", "gerente"), member("bianca", "analista", ["a"])], [client("a"), client("b")]);
    assert.deepEqual(map.seesAll.map((m) => m.id), ["olivia", "mateo"]);
    assert.deepEqual(map.links, [
      { from: 0, to: 0, role: "all" },
      { from: 1, to: 0, role: "analista" },
      { from: 0, to: 1, role: "all" },
    ]);
  });

  it("does not count or draw a client that is no longer active", () => {
    const map = accessMap([member("olivia", "dono"), member("theo", "leitor", ["gone"])], [client("a")]);
    assert.equal(map.people[0]?.total, 0);
    assert.deepEqual(map.links, [{ from: 0, to: 0, role: "all" }]);
  });

  it("shows a client of each person before it fills the remaining rows", () => {
    const clients = ["a", "b", "c", "d", "e"].map(client);
    const map = accessMap([member("olivia", "dono"), member("bianca", "analista", ["a", "b", "c"]), member("theo", "analista", ["e"])], clients, { people: 5, clients: 3 });
    assert.deepEqual(map.clients.map((c) => c.id), ["a", "b", "e"]);
    assert.equal(map.hiddenClients, 2);
  });

  it("names everyone assigned to a client, even people left out of the drawing", () => {
    const people = ["p1", "p2", "p3"].map((id) => member(id, "analista", ["a"]));
    const map = accessMap(people, [client("a")], { people: 2, clients: 7 });
    assert.equal(map.hiddenPeople, 1);
    assert.deepEqual(map.clients[0]?.seenBy, ["p1", "p2", "p3"]);
    assert.deepEqual(map.links.map((l) => l.from), [0, 1]);
  });
});

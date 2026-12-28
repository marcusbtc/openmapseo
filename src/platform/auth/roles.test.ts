import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  sees,
  inviteState,
  readRole,
  readProfilesJson,
  visibleProfiles,
  can,
  rejectChange,
  restricted,
  allowedRoute,
} from "./roles";

describe("team roles", () => {
  it("reads the role from the database and falls back to the most restricted one when it does not recognize it", () => {
    assert.equal(readRole("dono"), "dono");
    assert.equal(readRole("gerente"), "gerente");
    assert.equal(readRole("admin"), "leitor");
    assert.equal(readRole(null), "leitor");
  });

  it("gives each role only what it can do", () => {
    assert.equal(can("dono", "gerirEquipe"), true);
    assert.equal(can("gerente", "gerirEquipe"), false);
    assert.equal(can("gerente", "gerirConta"), true);
    assert.equal(can("analista", "gerirConta"), false);
    assert.equal(can("analista", "escrever"), true);
    assert.equal(can("leitor", "escrever"), false);
    assert.equal(restricted("dono"), false);
    assert.equal(restricted("gerente"), false);
    assert.equal(restricted("analista"), true);
    assert.equal(restricted("leitor"), true);
  });

  it("closes team, brand and connections to those who cannot", () => {
    assert.equal(allowedRoute("dono", "/app/team"), true);
    assert.equal(allowedRoute("gerente", "/app/team"), false);
    assert.equal(allowedRoute("gerente", "/app/brand"), true);
    assert.equal(allowedRoute("analista", "/app/alerts"), false);
    assert.equal(allowedRoute("analista", "/app/connections/businesses"), false);
    assert.equal(allowedRoute("analista", "/api/app/connect/google-empresa"), false);
    assert.equal(allowedRoute("gerente", "/api/app/connect/google-empresa?agent=1"), true);
    assert.equal(allowedRoute("analista", "/app/reviews"), true);
    assert.equal(allowedRoute("leitor", "/app/teams-of-others"), true);
    assert.equal(allowedRoute("leitor", "/app/team?x=1"), false);
  });

  it("filters the clients of analysts and viewers and leaves all to owners and managers", () => {
    const activeItems = ["a", "b", "c"];
    assert.equal(visibleProfiles("dono", [], activeItems), null);
    assert.equal(visibleProfiles("gerente", ["a"], activeItems), null);
    assert.deepEqual(visibleProfiles("analista", ["c", "a", "sumiu"], activeItems), ["a", "c"]);
    assert.deepEqual(visibleProfiles("leitor", [], activeItems), []);
    assert.equal(sees(null, "x"), true);
    assert.equal(sees(["a"], "x"), false);
  });

  it("does not leave the team without an owner or let a person change themselves", () => {
    const team = [
      { id: "d1", role: "dono" as const },
      { id: "g1", role: "gerente" as const },
    ];
    assert.equal(rejectChange(team, "d1", "d1", "gerente"), "a_si_mesmo");
    assert.equal(rejectChange(team, "g1", "d1", null), "ultimo_dono");
    assert.equal(rejectChange(team, "g1", "d1", "analista"), "ultimo_dono");
    assert.equal(rejectChange(team, "d1", "g1", null), null);
    const twoOwners = [...team, { id: "d2", role: "dono" as const }];
    assert.equal(rejectChange(twoOwners, "d2", "d1", "gerente"), null);
  });

  it("knows whether the invite is pending, accepted or expired", () => {
    const now = new Date("2026-12-13T12:00:00Z");
    assert.equal(inviteState({ acceptedAt: null, expiresAt: new Date("2026-12-14T00:00:00Z") }, now), "pendente");
    assert.equal(inviteState({ acceptedAt: null, expiresAt: new Date("2026-12-13T12:00:00Z") }, now), "vencido");
    assert.equal(inviteState({ acceptedAt: new Date(), expiresAt: new Date(0) }, now), "aceito");
  });

  it("reads the invite's client list without trusting the text", () => {
    assert.deepEqual(readProfilesJson('["a","b"]'), ["a", "b"]);
    assert.deepEqual(readProfilesJson('["a",3,null,""]'), ["a"]);
    assert.deepEqual(readProfilesJson("{"), []);
    assert.deepEqual(readProfilesJson('{"a":1}'), []);
  });
});

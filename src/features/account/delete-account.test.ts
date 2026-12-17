import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { configKeysToDelete } from "./config-keys";
import { MODELS_WITHOUT_RELATION } from "./unrelated-models";

const schema = readFileSync(new URL("../../../prisma/schema.base.prisma", import.meta.url), "utf8");
const models = [...schema.matchAll(/model (\w+) \{([\s\S]*?)\n\}/g)].map(([, name, body]) => ({ nome: name, corpo: body }));
const delegated = (name: string) => name[0].toLowerCase() + name.slice(1);

describe("delete account", () => {
  it("every model with accountId cascades or is on the list", () => {
    const missingItems = models
      .filter((m) => /^\s+accountId\s/m.test(m.corpo))
      .filter((m) => !/\bAccount\s+@relation\([^)]*onDelete: Cascade/.test(m.corpo))
      .map((m) => delegated(m.nome))
      .filter((d) => !(MODELS_WITHOUT_RELATION as readonly string[]).includes(d));
    assert.deepEqual(missingItems, []);
  });

  it("the list only has models that exist and store accountId", () => {
    for (const d of MODELS_WITHOUT_RELATION) {
      const m = models.find((x) => delegated(x.nome) === d);
      assert.ok(m, d);
      assert.match(m.corpo, /^\s+accountId\s/m, d);
    }
  });

  it("models tied to the user go with it", () => {
    for (const m of models.filter((x) => /^\s+userId\s/m.test(x.corpo))) {
      assert.match(m.corpo, /\bUser\??\s+@relation\([^)]*onDelete: Cascade/, m.nome);
    }
  });

  it("removes the draft and every extension pairing that names the account, and nothing else", () => {
    const pairing = (accountId: string) => JSON.stringify({ accountId, exp: 1, revogadoEm: null });
    const rows = [
      { key: "ficha.rascunho.acc-1", value: "{}" },
      { key: "ficha.rascunho.acc-2", value: "{}" },
      { key: "extension.jti-active", value: pairing("acc-1") },
      { key: "extension.jti-revoked", value: JSON.stringify({ accountId: "acc-1", exp: 1, revogadoEm: 2 }) },
      { key: "extension.jti-other", value: pairing("acc-2") },
      { key: "extension.jti-broken", value: "not json" },
      { key: "extension.bug-report.r1", value: JSON.stringify({ accountId: "acc-1" }) },
      { key: "integration.email.resend", value: JSON.stringify({ accountId: "acc-1" }) },
    ];
    assert.deepEqual(configKeysToDelete("acc-1", rows), ["ficha.rascunho.acc-1", "extension.jti-active", "extension.jti-revoked"]);
  });
});

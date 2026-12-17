import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { groupByAccount, matchesSearch, choosePrimary, normalize, type ListedLocation } from "./locations-selection";

const l = (id: string, title: string, extra: Partial<ListedLocation> = {}): ListedLocation => ({
  id,
  contaGoogle: "accounts/1",
  contaNome: "Marcus Exemplo",
  contaTipo: "PERSONAL",
  title: title,
  endereco: null,
  city: null,
  category: null,
  verificada: true,
  fechada: false,
  selecionada: false,
  ...extra,
});

describe("business selection: search, groups and primary", () => {
  it("search ignores accents and case and requires every word", () => {
    const x = l("1", "Clínica São José", { city: "Foz do Iguaçu", category: "Nutricionista" });
    assert.equal(normalize("São José"), "sao jose");
    assert.ok(matchesSearch(x, "sao jose"));
    assert.ok(matchesSearch(x, "NUTRI foz"));
    assert.ok(!matchesSearch(x, "nutri curitiba"));
    assert.ok(matchesSearch(x, "   "));
  });

  it("groups by account: personal, organization, groups; businesses in alphabetical order", () => {
    const groups = groupByAccount([
      l("a", "Zeta", { contaGoogle: "accounts/3", contaNome: "Grupo B", contaTipo: "LOCATION_GROUP" }),
      l("b", "beta"),
      l("c", "Alfa"),
      l("d", "Omega", { contaGoogle: "accounts/2", contaNome: "Rede", contaTipo: "ORGANIZATION" }),
    ]);
    assert.deepEqual(groups.map((g) => g.id), ["accounts/1", "accounts/2", "accounts/3"]);
    assert.deepEqual(groups[0].locais.map((x) => x.title), ["Alfa", "beta"]);
  });

  it("the primary follows whoever it was, else the first active one, else nobody", () => {
    assert.equal(choosePrimary([{ id: "a", favorite: false }, { id: "b", favorite: true }]), "b");
    assert.equal(choosePrimary([{ id: "a", favorite: false }, { id: "b", favorite: false }]), "a");
    assert.equal(choosePrimary([]), null);
  });
});

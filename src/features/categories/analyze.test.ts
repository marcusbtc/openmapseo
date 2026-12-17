import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { analyzeCategories, type CategoryCount, type GridBusiness, type CategoriesProfile, type GridPoint } from "./analyze";
import { gradePetShop, petShopKeyword, petShopProfile, keywordPoint } from "./pet-shop-grid";
import { PENDING_INCREASES, CURRENT_PRICE } from "@/features/gbp/prices";
import { PRICES, price } from "./price";

const business = (principal: string, extras: readonly string[] | null = []): GridBusiness => ({ nome: `Negócio ${principal}`, principal, extras });
const point = (id: string, ...top3: GridBusiness[]): GridPoint => ({ id, top3 });
const byName = (counts: readonly CategoryCount[]) => new Map(counts.map((c) => [c.nome, c]));
const kindsAndCategories = (analysis: ReturnType<typeof analyzeCategories>) => analysis.falta.suggestions.map((s) => [s.tipo, s.categoria]);

function analyze(grade: readonly GridPoint[], profile: CategoriesProfile = { principal: "Chaveiro", extras: [] }) {
  return analyzeCategories({ grade, perfil: profile, palavra: petShopKeyword, keywordPoint });
}

const petShop = analyzeCategories({ grade: gradePetShop, perfil: petShopProfile, palavra: petShopKeyword, keywordPoint });

describe("pet shop 49-point grid", () => {
  it("says in one line what the top 3 uses", () => {
    assert.equal(petShop.winners.frase, "Across 49 points, the top 3 lists 'Pet shop' as primary 31 times. It lists 'Tosador de animais' as an additional 22 times.");
  });

  it("points to Pet shop as the winning primary and Tosador de animais as the extra", () => {
    assert.equal(petShop.winners.principal?.nome, "Pet shop");
    assert.equal(petShop.winners.principal?.vezesPrincipal, 31);
    assert.equal(petShop.winners.adicional?.nome, "Tosador de animais");
    assert.equal(petShop.winners.adicional?.vezesAdicional, 22);
  });

  it("counts each category in the grid", () => {
    const c = byName(petShop.winners.counts);
    assert.equal(c.size, 7);
    assert.deepEqual(c.get("Pet shop"), { nome: "Pet shop", vezesPrincipal: 31, vezesAdicional: 0, pontos: 31 });
    assert.deepEqual(c.get("Clínica veterinária"), { nome: "Clínica veterinária", vezesPrincipal: 30, vezesAdicional: 0, pontos: 30 });
    assert.deepEqual(c.get("Hotel para animais"), { nome: "Hotel para animais", vezesPrincipal: 30, vezesAdicional: 0, pontos: 30 });
    assert.deepEqual(c.get("Banho e tosa"), { nome: "Banho e tosa", vezesPrincipal: 30, vezesAdicional: 0, pontos: 19 });
    assert.deepEqual(c.get("Pet hotel"), { nome: "Pet hotel", vezesPrincipal: 26, vezesAdicional: 0, pontos: 19 });
    assert.deepEqual(c.get("Tosador de animais"), { nome: "Tosador de animais", vezesPrincipal: 0, vezesAdicional: 22, pontos: 22 });
    assert.deepEqual(c.get("Creche para cães"), { nome: "Creche para cães", vezesPrincipal: 0, vezesAdicional: 5, pontos: 5 });
  });

  it("suggests switching the primary to Pet shop and adding Tosador de animais, and nothing else", () => {
    assert.deepEqual(kindsAndCategories(petShop), [
      ["trocar_principal", "Pet shop"],
      ["adicionar", "Tosador de animais"],
    ]);
  });

  it("does not suggest what the profile already has or what is under 40% of the points", () => {
    const suggested = petShop.falta.suggestions.map((s) => s.categoria);
    for (const name of ["Clínica veterinária", "Hotel para animais", "Banho e tosa", "Pet hotel", "Creche para cães"]) {
      assert.ok(!suggested.includes(name), `${name} não devia ser sugestão`);
    }
  });

  it("gives the steps in Google Business Profile", () => {
    const [swap, add] = petShop.falta.suggestions;
    assert.deepEqual(swap?.passos, [
      "Open the profile at business.google.com.",
      "Choose Edit profile, then Business category.",
      "Set the primary category to Pet shop and save.",
      "Move Clínica veterinária to additional categories so you keep a category that appears on 30 of 49 points.",
    ]);
    assert.deepEqual(add?.passos, [
      "Open the profile at business.google.com.",
      "Choose Edit profile, then Business category.",
      "Under additional categories, add Tosador de animais and save.",
    ]);
  });

  it("marks that the profile's primary differs from the winning one", () => {
    assert.equal(petShop.falta.differentPrimary, true);
  });

  it("does not apply the extras fallback, because every business brought the list", () => {
    assert.equal(petShop.missingAdditional, false);
  });
});

describe("single-keyword categories", () => {
  it("counts only the keyword point, without the categories of the other grid points", () => {
    const { palavra } = petShop;
    assert.equal(palavra.texto, "banho e tosa");
    const c = byName(palavra.counts);
    assert.equal(c.size, 3);
    assert.deepEqual(c.get("Banho e tosa"), { nome: "Banho e tosa", vezesPrincipal: 2, vezesAdicional: 0, pontos: 1 });
    assert.deepEqual(c.get("Pet shop"), { nome: "Pet shop", vezesPrincipal: 1, vezesAdicional: 1, pontos: 1 });
    assert.deepEqual(c.get("Tosador de animais"), { nome: "Tosador de animais", vezesPrincipal: 0, vezesAdicional: 1, pontos: 1 });
    assert.equal(c.has("Clínica veterinária"), false);
    assert.equal(c.has("Hotel para animais"), false);
  });
});

describe("40% of the points rule", () => {
  it("suggests the category at 2 of 5 points and not the one at 1 of 5", () => {
    const grade = [
      point("a", business("Chaveiro", ["Serralheria"])),
      point("b", business("Chaveiro", ["Serralheria"])),
      point("c", business("Chaveiro", ["Cópia de chaves"])),
      point("d", business("Chaveiro")),
      point("e", business("Chaveiro")),
    ];
    assert.deepEqual(kindsAndCategories(analyze(grade)), [["adicionar", "Serralheria"]]);
  });

  it("counts a point with an empty top 3 in the points total", () => {
    const grade = [
      point("a", business("Chaveiro", ["Serralheria"])),
      point("b", business("Chaveiro", ["Serralheria"])),
      point("c", business("Chaveiro")),
      point("d", business("Chaveiro")),
      point("e", business("Chaveiro")),
      point("f"),
    ];
    const analysis = analyze(grade);
    assert.deepEqual(analysis.falta.suggestions, []);
    assert.equal(analysis.winners.frase, "Across 6 points, the top 3 lists 'Chaveiro' as primary 5 times. It lists 'Serralheria' as an additional 2 times.");
  });

  it("does not suggest the winning primary when it is under 40% of the points", () => {
    const grade = [point("a", business("Padaria"), business("Padaria")), point("b"), point("c"), point("d"), point("e"), point("f")];
    const analysis = analyze(grade, { principal: "Confeitaria", extras: [] });
    assert.equal(analysis.winners.principal?.nome, "Padaria");
    assert.deepEqual(analysis.falta.suggestions, []);
  });
});

describe("line without an extra", () => {
  it("ends at the primary and does not invent an extra", () => {
    const grade = [point("a", business("Chaveiro")), point("b", business("Chaveiro"))];
    assert.equal(analyze(grade).winners.frase, "Across 2 points, the top 3 lists 'Chaveiro' as primary 2 times.");
  });
});

describe("primary tiebreak", () => {
  it("with the same count, the one in more points wins", () => {
    const grade = [point("a", business("Padaria"), business("Padaria")), point("b", business("Confeitaria")), point("c", business("Confeitaria"))];
    assert.equal(analyze(grade).winners.principal?.nome, "Confeitaria");
  });

  it("with equal counts and points, follows Portuguese alphabetical order", () => {
    const grade = [point("a", business("Padaria")), point("b", business("Ótica"))];
    assert.equal(analyze(grade).winners.principal?.nome, "Ótica");
  });
});

describe("extras fallback", () => {
  it("applies when a business came without the extras field, and still does not charge", () => {
    const analysis = analyze([point("a", business("Chaveiro", null), business("Chaveiro", ["Serralheria"]))]);
    assert.equal(analysis.missingAdditional, true);
    assert.deepEqual(price("reserva_adicionais"), { acao: "reserva_adicionais", charge: 3, pendente: 6 });
    assert.notEqual(price("reserva_adicionais").charge, 6);
    assert.equal(price("grade").charge, 0);
  });

  it("does not apply when the extras list comes empty", () => {
    assert.equal(analyze([point("a", business("Chaveiro", []))]).missingAdditional, false);
  });
});

describe("price table", () => {
  it("charges 0 for the grid and 5 for the keyword and the profile, with 8 pending", () => {
    assert.deepEqual(price("grade"), { acao: "grade", charge: 0, pendente: null });
    assert.deepEqual(price("palavra"), { acao: "palavra", charge: 5, pendente: 8 });
    assert.deepEqual(price("perfil"), { acao: "perfil", charge: 5, pendente: 8 });
    assert.equal(price("palavra").charge, CURRENT_PRICE.categoriasPalavra);
    assert.equal(price("perfil").charge, CURRENT_PRICE.categoriasPalavra);
    assert.equal(price("reserva_adicionais").charge, CURRENT_PRICE.categoriasGradeReserva);
    assert.equal(price("palavra").pendente, PENDING_INCREASES.find((item) => item.item === "categoriasPalavra")?.proposto);
    assert.equal(price("reserva_adicionais").pendente, PENDING_INCREASES.find((item) => item.item === "categoriasGradeReserva")?.proposto);
  });

  it("never charges 8 or 6", () => {
    assert.deepEqual(
      PRICES.map((l) => l.acao),
      ["grade", "palavra", "perfil", "reserva_adicionais"],
    );
    for (const row of PRICES) {
      assert.ok(row.charge === 0 || row.charge === 3 || row.charge === 5, `${row.acao} cobra ${row.charge}`);
      assert.notEqual(row.charge, 6);
      assert.notEqual(row.charge, 8);
    }
  });
});

describe("category names", () => {
  it("treats ' Pet  shop ' as 'Pet shop'", () => {
    const analysis = analyze([point("a", business(" Pet  shop "), business("Pet shop"))], { principal: "Pet shop", extras: [] });
    assert.deepEqual(analysis.winners.counts, [{ nome: "Pet shop", vezesPrincipal: 2, vezesAdicional: 0, pontos: 1 }]);
  });

  it("drops the extra equal to the primary and counts a repeated extra once", () => {
    const grade = [point("a", business("Pet shop", ["Pet shop", " Pet shop", "Tosador de animais", "Tosador  de animais "]))];
    const c = byName(analyze(grade).winners.counts);
    assert.deepEqual(c.get("Pet shop"), { nome: "Pet shop", vezesPrincipal: 1, vezesAdicional: 0, pontos: 1 });
    assert.deepEqual(c.get("Tosador de animais"), { nome: "Tosador de animais", vezesPrincipal: 0, vezesAdicional: 1, pontos: 1 });
  });

  it("recognizes a name with extra spaces in the profile", () => {
    const grade = [point("a", business("Pet shop")), point("b", business("Pet shop"))];
    const analysis = analyze(grade, { principal: " Pet  shop ", extras: [] });
    assert.deepEqual(analysis.falta.suggestions, []);
    assert.equal(analysis.falta.differentPrimary, false);
  });
});

describe("counts the line must not mix", () => {
  it("cites only the points where the category is primary", () => {
    const grade = [
      point("a", business("Pet shop"), business("Pet shop")),
      point("b", business("Store", ["Pet shop"])),
      point("c", business("Mercado", ["Pet shop"])),
      point("d", business("Farmácia", ["Pet shop"])),
      point("e", business("Hotel", ["Pet shop"])),
    ];
    const swap = analyze(grade, { principal: "Outra", extras: [] }).falta.suggestions[0];
    assert.equal(swap?.tipo, "trocar_principal");
    assert.equal(swap?.categoria, "Pet shop");
    assert.match(swap?.why ?? "", /on 1 of 5 points/);
    assert.doesNotMatch(swap?.why ?? "", /on 5 of 5/);
  });

  it("asks for the switch even when the winning primary is already among the extras", () => {
    const analysis = analyzeCategories({
      grade: gradePetShop,
      perfil: { principal: "Clínica veterinária", extras: ["Hotel para animais", "Pet shop"] },
      palavra: petShopKeyword,
      keywordPoint,
    });
    assert.deepEqual(kindsAndCategories(analysis), [
      ["trocar_principal", "Pet shop"],
      ["adicionar", "Tosador de animais"],
    ]);
  });

  it("marks the fallback when the keyword came without extras, and still does not charge", () => {
    const analysis = analyzeCategories({
      grade: gradePetShop,
      perfil: petShopProfile,
      palavra: petShopKeyword,
      keywordPoint: { id: "sem", top3: [{ nome: "A", principal: "Banho e tosa", extras: null }] },
    });
    assert.equal(analysis.missingAdditional, true);
    assert.equal(price("reserva_adicionais").charge, 3);
  });

  it("uses the singular when the count is 1", () => {
    const analysis = analyze([point("a", business("Chaveiro"))], { principal: "Padaria", extras: [] });
    assert.equal(analysis.winners.frase, "Across 1 point, the top 3 lists 'Chaveiro' as primary 1 time.");
    assert.match(analysis.falta.suggestions[0]?.why ?? "", /1 top-3 business uses Chaveiro as primary, on 1 point/);
  });

  it("drops a blank category", () => {
    const grade = [point("a", business("Pet shop", ["  ", "Pet shop"])), point("b", business("Pet shop", [""]))];
    const analysis = analyze(grade, { principal: "Outra", extras: ["", "  "] });
    assert.equal(analysis.winners.adicional, null);
    assert.equal(analysis.winners.frase, "Across 2 points, the top 3 lists 'Pet shop' as primary 2 times.");
    assert.deepEqual(analysis.falta.perfil.extras, []);
  });
});


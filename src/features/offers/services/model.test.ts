import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { OfferItem } from "@/features/offers/model";

import { googleStatus, IDEAS_SHOWN, nextServiceStep, serviceIdeas, servicesIn, type IdeaFacts } from "./model";

const item = (name: string, more: Partial<OfferItem> = {}): OfferItem => ({ id: name, name, description: "Text", price: "", photos: 0, onGoogle: true, ...more });
const facts = (more: Partial<IdeaFacts>): IdeaFacts => ({ businessName: "Café Aurora", city: "São Paulo", primaryCategory: "Cafeteria", additionalCategories: [], profileServices: [], searchTerms: [], listed: [], ...more });
const term = (text: string, searches: number | null = 10, below: number | null = null) => ({ term: text, searches, below });

describe("next step of the services screen", () => {
  it("follows one order when Google is connected", () => {
    assert.equal(nextServiceStep([], "connected"), "read");
    assert.equal(nextServiceStep([item("a"), item("b", { onGoogle: false, description: "" })], "connected"), "send");
    assert.equal(nextServiceStep([item("a"), item("b", { description: "" })], "connected"), "describe");
    assert.equal(nextServiceStep([item("a")], "connected"), "add");
  });

  it("asks for the connection only once there is a service to compare", () => {
    assert.equal(nextServiceStep([], "disconnected"), "add");
    assert.equal(nextServiceStep([item("a")], "disconnected"), "connect");
    assert.equal(nextServiceStep([item("a")], "disconnected", false), "add");
    assert.equal(nextServiceStep([item("a")], "dropped"), "reconnect");
    assert.equal(nextServiceStep([item("a")], "unlinked"), "link");
    assert.equal(nextServiceStep([item("a")], "sample"), "add");
  });

  it("reads the state of the connection", () => {
    assert.equal(googleStatus({ type: "conectado", business: null }, false), "connected");
    assert.equal(googleStatus({ type: "sem_vinculo", business: null }, false), "unlinked");
    assert.equal(googleStatus({ type: "conectado", business: null }, true), "sample");
    assert.equal(googleStatus(null, false), "sample");
  });
});

describe("views of the list", () => {
  it("filters by what is missing and by the search", () => {
    const items = [item("Brunch"), item("Coffee beans", { onGoogle: false, description: "" }), item("Events", { onGoogle: false })];
    assert.deepEqual(servicesIn(items, "onlyHere").map((i) => i.name), ["Coffee beans", "Events"]);
    assert.deepEqual(servicesIn(items, "noDescription").map((i) => i.name), ["Coffee beans"]);
    assert.deepEqual(servicesIn(items, "onlyHere", "event").map((i) => i.name), ["Events"]);
    assert.equal(servicesIn(items, "all").length, 3);
  });
});

describe("ideas for the list", () => {
  it("puts the services of the profile first and leaves out the ones already listed", () => {
    const ideas = serviceIdeas(facts({ listed: ["Brunch"], profileServices: ["brunch", "Entrega em casa", "Entrega em casa"], searchTerms: [term("bolo de aniversário", 310)] }));
    assert.deepEqual(ideas, [
      { name: "Entrega em casa", source: "profile" },
      { name: "Bolo de aniversário", source: "searches", searches: 310, below: null },
    ]);
  });

  it("leaves out searches for the brand, for the category alone and for what a service already covers", () => {
    const searchTerms = [term("café aurora"), term("cafeteria perto de mim"), term("cafeteria são paulo"), term("café da manhã"), term("almoço", null, 15)];
    const ideas = serviceIdeas(facts({ businessName: "Aurora", listed: ["Cestas de café da manhã"], searchTerms }));
    assert.deepEqual(ideas, [{ name: "Almoço", source: "searches", searches: null, below: 15 }]);
  });

  it("does not repeat a search with the same words and stops at the limit", () => {
    const searchTerms = [term("pão francês", 90), term("francês pão perto de mim", 80), ...["um", "dois", "tres", "quatro", "cinco", "seis", "sete"].map((n) => term(`bolo ${n}`))];
    const ideas = serviceIdeas(facts({ searchTerms }));
    assert.equal(ideas.length, IDEAS_SHOWN);
    assert.equal(ideas.filter((i) => i.name.toLowerCase().includes("franc")).length, 1);
  });
});

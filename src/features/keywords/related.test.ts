import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { findRelated, RELATED_MAX } from "./related";
import type { ResearchRequest, SearchTerm } from "./types";
import { cityOf } from "./types";

const SHOES = { product: "running shoes", country: "US", synonyms: ["trainers"] };

const idea = (keyword: string, search_volume: number | null) => ({ keyword, search_volume, competition: "LOW", cpc: 1, monthly_searches: null });

function known(text: string, value: number): SearchTerm {
  return { texto: text, origem: "variacao", localIntent: false, volume: { tipo: "numero", valor: value }, tendencia: { tipo: "sem_tendencia" }, concorrencia: "baixa", cpc: 1, intent: "broad", boaParaGrade: false };
}

function answering(rounds: ReadonlyArray<ReturnType<typeof idea>[]>) {
  const asked: string[][] = [];
  return {
    asked,
    ask: (seeds: readonly string[]) => {
      asked.push([...seeds]);
      return rounds[asked.length - 1] ?? [];
    },
  };
}

describe("related keywords", () => {
  it("starts from the names and the keywords already found, then goes one step further from the closest new ones", async () => {
    const google = answering([[idea("trail running shoes", 900), idea("marathon socks", 5000)], [idea("waterproof running shoe", 300), idea("car tires", 9000)]]);
    const terms = await findRelated(SHOES, [known("running shoes", 9999)], google.ask);
    assert.deepEqual(google.asked, [["running shoes", "trainers"], ["trail running shoes"]]);
    assert.deepEqual(terms.map((term) => term.texto), ["marathon socks", "trail running shoes", "waterproof running shoe"]);
    assert.equal(terms.every((term) => term.origem === "related" && !term.boaParaGrade), true);
  });

  it("leaves out what is already listed, repeats and keywords without searches", async () => {
    const google = answering([[idea("Running Shoes", 10), idea("red running shoes", 20), idea("réd running shoes", 20), idea("blue running shoes", null)]]);
    const terms = await findRelated(SHOES, [known("running shoes", 10)], google.ask);
    assert.equal(terms.length, 1);
  });

  it("never asks for more than three reads of 20 keywords, and gives back at most 400 keywords with the same subject first", async () => {
    const close = Array.from({ length: 390 }, (_, i) => idea(`running shoes model ${i}`, 10 + i));
    const far = Array.from({ length: 50 }, (_, i) => idea(`sports watch ${i}`, 90_000 + i));
    const google = answering([[...far, ...close], [], []]);
    const terms = await findRelated(SHOES, [], google.ask);
    assert.deepEqual(google.asked.map((seeds) => seeds.length), [2, 20, 20]);
    assert.equal(new Set(google.asked.flat()).size, 42);
    assert.equal(terms.length, RELATED_MAX);
    assert.equal(terms.filter((term) => term.texto.startsWith("running")).length, 390);
  });

  it("does not take a connecting word as the subject", async () => {
    const google = answering([[idea("clothes for dogs", 50), idea("gift for mom", 80)], []]);
    await findRelated({ product: "jackets for dogs", country: "US", synonyms: [] }, [], google.ask);
    assert.deepEqual(google.asked[1], ["clothes for dogs"]);
  });

  it("marks the ones that name the city of a local business as good for the grid", async () => {
    const request: ResearchRequest = { service: "dentist", synonyms: [], perfil: { cidade: cityOf("Austin")!, neighborhoods: [] } };
    const terms = await findRelated(request, [], answering([[idea("dentist in austin", 40), idea("dentist salary", 90)]]).ask);
    assert.deepEqual(terms.map((term) => [term.texto, term.boaParaGrade]), [["dentist salary", false], ["dentist in austin", true]]);
  });
});

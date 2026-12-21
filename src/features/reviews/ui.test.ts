import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { translator } from "@/platform/i18n/translator";

import { draftCost, SAMPLE_WRITER, draftText, type Writer } from "./machine";
import { changeNotice, whenLabel } from "./ui";

const read = (loc: string) => JSON.parse(readFileSync(new URL(`../../../messages/${loc}.json`, import.meta.url), "utf8")) as { app: { reviews: Record<string, unknown> } };

function leaves(obj: unknown, prefix = ""): string[] {
  if (typeof obj === "string") return [prefix];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

test("the review screen copy exists in the three languages, and the English has no Portuguese", () => {
  const base = leaves(read("en").app.reviews).sort();
  assert.ok(base.length > 50);
  assert.deepEqual(leaves(read("pt-BR").app.reviews).sort(), base);
  assert.deepEqual(leaves(read("es").app.reviews).sort(), base);
  assert.equal(/[áàâãéêíóôõúç]/i.test(JSON.stringify(read("en").app.reviews)), false);
  const en = translator("en", "app.reviews");
  assert.match(en("title"), /Reviews/);
  assert.match(en("draftButton", { credits: 0 }), /0 credits/);
  assert.match(en("draftButton", { credits: 1 }), /1 credit$/);
  assert.equal(changeNotice(en, 1, 1), "1 new and 1 changed");
  assert.equal(changeNotice(en, 2, 0), "2 new");
  assert.equal(changeNotice(translator("pt-BR", "app.reviews"), 1, 2), "1 nova e 2 mudaram");
});

test("the review age follows the language", () => {
  const now = new Date("2026-12-16T15:00:00.000Z");
  assert.equal(whenLabel("2026-12-16T12:00:00.000Z", now, "en"), "Today");
  assert.equal(whenLabel("2026-12-15T12:00:00.000Z", now, "en"), "Yesterday");
  assert.equal(whenLabel("2026-12-13T12:00:00.000Z", now, "en"), "3 days ago");
  assert.equal(whenLabel("2026-12-08T12:00:00.000Z", now, "en"), "Last week");
  assert.equal(whenLabel("2026-11-22T12:00:00.000Z", now, "en"), "Nov 22, 2026");
  assert.equal(whenLabel("2026-12-15T12:00:00.000Z", now, "pt-BR"), "Ontem");
  assert.equal(whenLabel("nope", now, "en"), "");
});

test("the reply draft follows the language, English by default", () => {
  const text = draftText({ autor: "Bruno", estrelas: 2 });
  assert.match(text, /^Hi Bruno/);
  assert.doesNotMatch(text, /https?:/);
  assert.match(draftText({ autor: "Bruno", estrelas: 2 }, "pt-BR"), /^Olá, Bruno/);
  assert.match(draftText({ autor: "Bruno", estrelas: 5 }, "es"), /^Hola, Bruno/);
});

test("with a sample writer the draft is free, and the price shows once, on the button that spends", () => {
  for (const origin of ["chave_cliente", "nossa"] as const) assert.equal(draftCost(origin, SAMPLE_WRITER), 0);
  const real: Writer = { source: "real", escrever: draftText };
  assert.equal(draftCost("chave_cliente", real), 0);
  assert.equal(draftCost("nossa", real), 1);

  const page = ["../../app/app/reviews/page.tsx", "./profile-filters.tsx", "./profile-review-item.tsx"].map((path) => readFileSync(new URL(path, import.meta.url), "utf8")).join("\n");
  assert.equal(page.split('t("draftButton", { credits: ctx.preco })').length, 2);
  assert.doesNotMatch(page, /priceWith|priceNotice/);
});

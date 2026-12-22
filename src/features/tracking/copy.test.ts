import assert from "node:assert/strict";
import test from "node:test";

import { scheduleTexts } from "./copy";

const t = (key: string, values?: Record<string, string | number>) => (values ? `${key} ${JSON.stringify(values)}` : key);
const texts = (creditos: number) => scheduleTexts(t, { lede: "", creditos, atual: null, locale: "en" });

test("a scheduled run that costs credits states the price", () => {
  assert.match(texts(3).weeklyCost ?? "", /"credits":3/);
  assert.match(texts(3).monthlyCost ?? "", /"credits":3/);
});

test("a scheduled run that costs nothing states no price", () => {
  assert.equal(texts(0).weeklyCost, null);
  assert.equal(texts(0).monthlyCost, null);
});

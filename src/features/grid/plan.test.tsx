import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import { GridBusiness } from "./business";
import { GridEmpty, GridScreen } from "./grid-screen";
import { GRID_TEXTS_EN } from "./grid-texts";
import { vistaGrade } from "./grid-view";
import { oddSizes, SPACING_METERS, STEP_METERS } from "./model";
import { fullPlan, PLAN_TEXT_KEYS, planPreview, planSpanKm, type PlanTexts } from "./plan";
import { PlanMap } from "./plan-map";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "grid-plan-"));
process.env.DATABASE_URL = `file:${path.join(directory, "plan.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { previewPlace, saveProfilePosition } = await import("./store");

type GridMessages = Messages & { app: { grid: Record<string, unknown>; empresas: Record<string, string> } };
const read = (locale: string) => JSON.parse(readFileSync(new URL(`../../../messages/${locale}.json`, import.meta.url), "utf8")) as GridMessages;
const MESSAGES = { en: read("en"), "pt-BR": read("pt-BR"), es: read("es") };
type Locale = keyof typeof MESSAGES;

const GOIANIA = { latitude: -16.6769539, longitude: -49.2754011 };
const swap = async () => ({ ok: true as const });
const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length;

function business(locale: Locale, options: Array<{ id: string; name: string; city: string | null }>, canEdit = true) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="America/Sao_Paulo">
      <GridBusiness options={options} current={options[0]!.id} canEdit={canEdit} withGoogle={false} label={MESSAGES[locale].app.empresas.pickerLabel!} swap={swap} />
    </NextIntlClientProvider>,
  );
}

const TWO = [
  { id: "a", name: "Padaria Bella Paulista", city: "São Paulo" },
  { id: "b", name: "Fetal Clinic Test", city: "Goiânia" },
];

function plan(size: number, source: "exact" | "address" | "city", locale: Locale = "en") {
  const texts = MESSAGES[locale].app.grid as Record<string, string>;
  const state = fullPlan(size);
  return renderToStaticMarkup(
    <PlanMap
      plan={planPreview(GOIANIA, size)}
      active={state.active}
      texts={Object.fromEntries(PLAN_TEXT_KEYS.map((key) => [key, texts[key]!])) as PlanTexts}
      name="Fetal Clinic Test"
      address="Rua 3A 211, Setor Aeroporto, Goiânia, GO"
      city="Goiânia"
      source={source}
      lang={locale}
      spanKm={planSpanKm(state)}
    />,
  );
}

describe("business choice on the grid screen", () => {
  it("shows the select of businesses in use when the person has two or more", () => {
    const html = business("en", TWO);
    assert.match(html, /<label for="emp-principal">Business in use<\/label>/);
    assert.equal(count(html, /<select/g), 1);
    assert.equal(count(html, /<option/g), 2);
    assert.match(html, /<option value="a" selected="">Padaria Bella Paulista · São Paulo<\/option>/);
    assert.match(html, /<option value="b">Fetal Clinic Test · Goiânia<\/option>/);
    assert.doesNotMatch(html, /<select[^>]*disabled/);
  });

  it("locks the select for someone who may not change the business in use", () => {
    assert.match(business("en", TWO, false), /<select[^>]*disabled=""/);
  });

  it("shows the name and city as plain text when there is one business", () => {
    for (const [locale, label] of [["en", "Business in use"], ["pt-BR", "Empresa em uso"], ["es", "Negocio en uso"]] as const) {
      const html = business(locale, [TWO[0]!]);
      assert.doesNotMatch(html, /<select/);
      assert.match(html, new RegExp(`${label}</span>`));
      assert.match(html, /Padaria Bella Paulista · São Paulo/);
    }
    assert.match(business("en", [{ id: "c", name: "Solo Shop", city: null }]), />Solo Shop<\/span>/);
  });

  it("sits under the title on the empty screen and on the screen with a reading, with one h1 each", () => {
    const row = <p data-grid="business">Solo Shop</p>;
    const empty = renderToStaticMarkup(<GridEmpty aviso={<p>none</p>} business={row} />);
    const reading = renderToStaticMarkup(<GridScreen vista={vistaGrade({})} business={row} />);
    for (const html of [empty, reading]) {
      assert.equal(count(html, /<h1/g), 1);
      assert.equal(count(html, /data-grid="business"/g), 1);
      assert.ok(html.indexOf("</header>") < html.indexOf('data-grid="business"'));
    }
    assert.doesNotMatch(renderToStaticMarkup(<GridScreen vista={vistaGrade({})} />), /data-grid="business"/);
  });
});

describe("map before the first reading", () => {
  it("plans side × side pins inside the map window for every odd size and every spacing", () => {
    for (const spacing of SPACING_METERS) {
      for (const size of oddSizes()) {
        const preview = planPreview(GOIANIA, size, spacing);
        assert.equal(preview.pins.length, size * size);
        assert.equal(preview.spacing, spacing);
        assert.ok(preview.tiles.length > 0);
        for (const place of [...preview.pins, preview.business]) {
          assert.ok(place.left > 0 && place.left < 100 && place.topo > 0 && place.topo < 100, `size ${size} spacing ${spacing}`);
        }
        assert.ok(Math.abs(preview.business.left - 50) < 2 && Math.abs(preview.business.topo - 50) < 2, `size ${size}`);
        const centre = preview.pins.find((pin) => pin.row === 0 && pin.column === 0)!;
        assert.deepEqual({ left: centre.left, topo: centre.topo }, preview.business);
        assert.ok(Math.abs(preview.pitchX - 100 / size) < 100 / size / 2, `pitch ${size}`);
      }
    }
    assert.equal(STEP_METERS, 1000);
  });

  it("draws the business pin, one button per pin except the centre, and the OpenStreetMap credit for 3×3, 7×7 and 15×15", () => {
    for (const size of [3, 7, 15]) {
      const html = plan(size, "address");
      assert.equal(count(html, /class="gr-plan-hit"/g), size * size - 1);
      assert.equal(count(html, /class="gr-plan-dot"/g), size * size);
      assert.equal(count(html, /class="gr-plan-pin"/g), 1);
      assert.doesNotMatch(html, /cx-grid-dot/);
      assert.match(html, /https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png/);
      assert.match(html, /href="https:\/\/www\.openstreetmap\.org\/copyright"/);
      assert.match(html, new RegExp(`${size * size} pins, 1 km apart, across a ${size - 1} km × ${size - 1} km square`));
      assert.match(html, new RegExp(`aria-label="Map around Fetal Clinic Test with the ${size * size} planned pins"`));
      assert.match(html, new RegExp(`Tap a pin to leave it out\\. ${size * size} of ${size * size} pins on\\.`));
      assert.doesNotMatch(html, /oml-btn"|<h1/);
    }
  });

  it("says where the position came from unless it is the exact pin", () => {
    assert.match(plan(7, "address"), /Approximate position from the address\. The first reading uses the exact pin from Google Maps\./);
    assert.match(plan(7, "city"), /Approximate position: the center of Goiânia\./);
    assert.doesNotMatch(plan(7, "exact"), /Approximate/);
    assert.match(plan(7, "exact"), /Rua 3A 211, Setor Aeroporto, Goiânia, GO/);
    assert.match(plan(7, "address", "pt-BR"), /Posição aproximada a partir do endereço\./);
    assert.match(plan(7, "city", "es"), /Posición aproximada: el centro de Goiânia\./);
    for (const locale of ["en", "pt-BR", "es"] as const) assert.doesNotMatch(plan(5, "city", locale), /\{\w+\}/);
  });

  it("has the same grid texts in the three languages, each with the values it needs", () => {
    const keys = (locale: Locale) => Object.keys(MESSAGES[locale].app.grid).sort();
    assert.deepEqual(keys("pt-BR"), keys("en"));
    assert.deepEqual(keys("es"), keys("en"));
    for (const key of Object.keys(GRID_TEXTS_EN)) assert.ok(key in MESSAGES.en.app.grid, key);
    for (const locale of ["en", "pt-BR", "es"] as const) {
      const grid = MESSAGES[locale].app.grid as Record<string, string>;
      assert.match(grid.planCoverage!, /\{total\}.*\{step\} km.*\{span\} km × \{span\} km/);
      assert.match(grid.planFromCity!, /\{city\}/);
      assert.match(grid.planAria!, /\{name\}.*\{n\}/);
      assert.match(grid.planFromAddress!, /Google Maps/);
      assert.ok(grid.planNoMap);
      assert.match(grid.pinsOn!, /\{on\}.*\{total\}/);
      assert.match(grid.pinLabel!, /\{where\}.*\{state\}/);
      for (const key of ["pinNorth", "pinSouth", "pinEast", "pinWest", "runPins", "spacingValue"]) assert.match(grid[key]!, /\{(n|km)\}/, key);
      assert.match(grid.sizeValue!, /\{n\}.*\{step\}/);
      assert.match(grid.readingPins!, /\{keyword\}.*\{total\}.*\{step\}.*\{date\}/);
    }
  });
});

describe("position kept on the profile", () => {
  const realFetch = globalThis.fetch;
  const asked: string[] = [];
  let serial = 0;

  function answer(body: unknown) {
    globalThis.fetch = (async (url: URL | string) => {
      asked.push(String(url));
      return new Response(JSON.stringify(body), { status: 200 });
    }) as unknown as typeof fetch;
  }

  async function profile(data: { address: string | null; city: string | null }) {
    serial += 1;
    const account = await db.account.create({ data: { name: `Grid ${serial}` } });
    const created = await db.googleProfile.create({ data: { accountId: account.id, name: `Business ${serial}`, source: "manual", ...data } });
    return { accountId: account.id, id: created.id };
  }

  const row = (id: string) => db.googleProfile.findUnique({ where: { id }, select: { latitude: true, longitude: true, positionSource: true } });

  after(async () => {
    globalThis.fetch = realFetch;
    await db.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  });

  it("geocodes the address once with OpenStreetMap, stores it, and never calls a paid source for the preview", async () => {
    const p = await profile({ address: `Rua ${Date.now()} 211, Setor Aeroporto, Goiânia, GO`, city: "Goiânia" });
    asked.length = 0;
    answer([{ lat: "-16.6769539", lon: "-49.2754011" }]);
    const first = await previewPlace(p.accountId, p.id);
    assert.deepEqual(first.position, { latitude: -16.6769539, longitude: -49.2754011, source: "address" });
    assert.deepEqual(await row(p.id), { latitude: -16.6769539, longitude: -49.2754011, positionSource: "address" });
    const second = await previewPlace(p.accountId, p.id);
    assert.deepEqual(second.position, first.position);
    assert.equal(asked.length, 1);
    assert.ok(asked.every((url) => new URL(url).hostname === "nominatim.openstreetmap.org"));
  });

  it("uses the centre of the latest real reading as exact without any request", async () => {
    const p = await profile({ address: "Rua Haddock Lobo, 354, São Paulo", city: "São Paulo" });
    await db.gridReading.create({
      data: { accountId: p.accountId, profileId: p.id, reference: `r-${p.id}`, keyword: "padaria", size: 3, source: "real", latitude: -23.5562, longitude: -46.66, pointsJson: "[]", average: 1, nearAverage: 1, inTop3: 0, inTop20: 0, total: 9 },
    });
    asked.length = 0;
    answer([{ lat: "1", lon: "1" }]);
    assert.deepEqual((await previewPlace(p.accountId, p.id)).position, { latitude: -23.5562, longitude: -46.66, source: "exact" });
    assert.equal(asked.length, 0);
    assert.equal((await row(p.id))?.positionSource, "exact");
  });

  it("lets an exact position replace an approximate one, never the other way round", async () => {
    const p = await profile({ address: null, city: null });
    await saveProfilePosition(p.id, { latitude: -16.68, longitude: -49.25, source: "city" });
    assert.equal((await row(p.id))?.positionSource, "city");
    await saveProfilePosition(p.id, { latitude: -16.677, longitude: -49.275, source: "address" });
    assert.equal((await row(p.id))?.positionSource, "address");
    await saveProfilePosition(p.id, { latitude: -16.6741, longitude: -49.2702, source: "exact" });
    await saveProfilePosition(p.id, { latitude: -16.68, longitude: -49.25, source: "city" });
    assert.deepEqual(await row(p.id), { latitude: -16.6741, longitude: -49.2702, positionSource: "exact" });
  });

  it("gives no position, and no map, for a business with neither address nor city", async () => {
    const p = await profile({ address: null, city: null });
    asked.length = 0;
    assert.deepEqual(await previewPlace(p.accountId, p.id), { position: null, address: null, city: null });
    assert.equal(asked.length, 0);
    assert.equal(await previewPlace(p.accountId, "missing").then((place) => place.position), null);
  });
});

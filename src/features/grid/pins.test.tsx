import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { ClientBrand } from "@/features/reports/brand-base";
import { gradeDoMes } from "@/features/reports/monthly";
import { gridChange, type GridHistoryPoint } from "@/features/tracking/model";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import ptBR from "../../../messages/pt-BR.json";

import { GridScreen } from "./grid-screen";
import { GRID_TEXTS_EN } from "./grid-texts";
import { readingView } from "./grid-view";
import { latticePoints, readOffsets, shapeKey, spacingFromKm, squareOffsets, type PinOffset } from "./lattice";
import { gridCost, listLevelRate, gridPoints, gridShape, gridSize, gridSizes, gridSummary, shapeCells, shapePoints, type GridLevel, type GridPoint } from "./model";
import { activeOffsets, addRing, canAddRing, fullPlan, isFullSquare, planFrom, planRequest, planSpanKm, resetPlan, togglePin } from "./plan";
import { PLAN_TEXT_KEYS, type PlanTexts } from "./plan";
import { pinLabel } from "./plan-map";
import { MAPS_QUEUE, runGrid, type DepsGrade, type GridInput, type NewGridReading } from "./scan";
import { SHARE_TEXT_KEYS, shareView, type ShareTexts } from "./share-model";
import { GridSharePage } from "./share-page";
import { gridPdf } from "./share-pdf";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { actionByName, inputJsonSchema, outputJsonSchema, parseInput } = await import("@/features/account-api/tools");
const { AccountApiError } = await import("@/features/account-api/failures");

const CENTER = { latitude: -16.6769539, longitude: -49.2754011 };
const TEN: PinOffset[] = [
  [-3, 3],
  [-2, -2],
  [-1, 0],
  [0, -1],
  [0, 0],
  [0, 1],
  [1, 0],
  [2, 2],
  [3, -3],
  [3, 3],
];

function withEnv(values: Record<string, string | undefined>, run: () => void | Promise<void>) {
  const saved = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  const restore = () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  const result = run();
  if (result instanceof Promise) return result.finally(restore);
  restore();
  return undefined;
}

const GRID_LEVEL_NAMES: GridLevel[] = ["standard", "premium", "ultra"];
const BILLING_ON = { BILLING: undefined, CREDIT_DISCOUNT_PERCENT: undefined, CREDIT_DISCOUNT_UNTIL: undefined };
const HALF_OFF = { BILLING: undefined, CREDIT_DISCOUNT_PERCENT: "50", CREDIT_DISCOUNT_UNTIL: "2999-12-31" };

describe("pin offsets", () => {
  it("accept unique integer offsets inside the 15 × 15 lattice that include the centre, sorted row by row", () => {
    assert.deepEqual(readOffsets([[0, 1], [0, 0], [-7, 7]]), [
      [-7, 7],
      [0, 0],
      [0, 1],
    ]);
    assert.deepEqual(readOffsets([[-0, 0]]), [[0, 0]]);
    assert.equal(readOffsets(squareOffsets(15))?.length, 225);
  });

  it("refuse anything else", () => {
    const bad: unknown[] = [
      undefined,
      null,
      "[[0,0]]",
      [],
      [[0, 1]],
      [[0, 0], [0, 0]],
      [[0, 0], [8, 0]],
      [[0, 0], [0, -8]],
      [[0, 0], [1.5, 0]],
      [[0, 0], [1]],
      [[0, 0], [1, 2, 3]],
      [[0, 0], ["1", 2]],
      [[0, 0], { row: 1, col: 2 }],
      [[0, 0], [Number.NaN, 1]],
      [...squareOffsets(15), [0, 0]],
    ];
    for (const raw of bad) assert.equal(readOffsets(raw), null, JSON.stringify(raw));
  });

  it("allow only 0.5, 1, 2 and 5 km between pins, 1 km when nothing is sent", () => {
    assert.deepEqual([0.5, 1, 2, 5].map(spacingFromKm), [500, 1000, 2000, 5000]);
    assert.equal(spacingFromKm(undefined), 1000);
    assert.equal(spacingFromKm(null), 1000);
    for (const raw of [0, 0.75, 3, 10, -1, "1", Number.NaN, Infinity, [1]]) assert.equal(spacingFromKm(raw), null, String(raw));
  });
});

describe("grid shape", () => {
  it("without pins or spacing is today's full square at 1 km, for every size", () => {
    for (const size of gridSizes()) {
      const shape = gridShape({ size })!;
      assert.deepEqual(shape, { size, spacing: 1000, pins: null });
      assert.deepEqual(shapePoints(CENTER, shape), gridPoints(CENTER, size));
    }
    assert.equal(gridShape({ size: 2 }), null);
    assert.equal(gridShape({ size: 16 }), null);
    assert.equal(gridShape({ size: 7, spacingKm: 3 }), null);
    assert.equal(gridShape({ size: 7, pins: [[0, 1]] }), null);
  });

  it("takes its side from the pins, ignores the size sent, and stores a full square as plain", () => {
    assert.deepEqual(gridShape({ size: 3, pins: TEN, spacingKm: 2 }), { size: 7, spacing: 2000, pins: TEN });
    assert.deepEqual(gridShape({ size: 15, pins: [[0, 0]] }), { size: 3, spacing: 1000, pins: [[0, 0]] });
    assert.deepEqual(gridShape({ size: 4, pins: squareOffsets(5), spacingKm: 0.5 }), { size: 5, spacing: 500, pins: null });
    const cells = shapeCells(gridShape({ size: 3, pins: TEN })!);
    assert.deepEqual(cells[0], { row: 0, column: 6 });
    assert.equal(cells.length, 10);
  });

  it("puts neighbouring pins the chosen distance apart", () => {
    for (const spacing of [500, 1000, 2000, 5000] as const) {
      const [a, b] = latticePoints(CENTER, 3, spacing);
      const meters = ((b!.longitude - a!.longitude) * Math.PI * 6_378_137 * Math.cos((CENTER.latitude * Math.PI) / 180)) / 180;
      assert.ok(Math.abs(meters - spacing) < 1, String(spacing));
    }
  });

  it("gives the same key to an old reading and a plain 1 km reading, and a different one to a custom set", () => {
    assert.equal(shapeKey(7, null, 1000), "7|1000|square");
    assert.notEqual(shapeKey(7, null, 1000), shapeKey(7, null, 2000));
    assert.notEqual(shapeKey(7, null, 1000), shapeKey(7, TEN, 1000));
    assert.equal(shapeKey(7, [...TEN].reverse(), 1000), shapeKey(7, TEN, 1000));
  });
});

describe("plan editing", () => {
  it("switches a pin off and on, never the centre", () => {
    const start = fullPlan(7);
    const off = togglePin(start, -3, 2);
    assert.equal(off.active.size, 48);
    assert.equal(togglePin(off, -3, 2).active.size, 49);
    assert.equal(togglePin(start, 0, 0), start);
    assert.equal(togglePin(start, 4, 0), start);
    assert.equal(isFullSquare(start), true);
    assert.equal(isFullSquare(off), false);
  });

  it("adds a ring of switched-off pins up to 15 × 15 and resets to the full square", () => {
    let state = fullPlan(11);
    state = addRing(state);
    assert.equal(state.side, 13);
    assert.equal(state.active.size, 121);
    state = togglePin(state, -6, 6);
    assert.equal(state.active.size, 122);
    state = addRing(state);
    assert.equal(state.side, 15);
    assert.equal(canAddRing(state), false);
    assert.equal(addRing(state), state);
    const reset = resetPlan(state);
    assert.deepEqual([reset.side, reset.active.size, reset.ringAdded], [11, 121, false]);
  });

  it("asks the server for the full square without pins, and for the pins of a custom set", () => {
    assert.deepEqual(planRequest(fullPlan(7)), { tamanho: 7, spacingKm: 1 });
    assert.deepEqual(planRequest({ ...fullPlan(5), spacing: 5000 }), { tamanho: 5, spacingKm: 5 });
    const custom = togglePin(togglePin(fullPlan(3), -1, -1), 1, 1);
    assert.deepEqual(planRequest(custom), { tamanho: 3, spacingKm: 1, pins: activeOffsets(custom) });
    assert.equal(activeOffsets(custom).length, 7);
    const ringOn = togglePin(addRing(fullPlan(3)), -2, 0);
    assert.deepEqual(planRequest(ringOn).tamanho, 5);
    assert.equal(planRequest(ringOn).pins?.length, 10);
    assert.equal(planSpanKm(ringOn), 4);
    assert.equal(planSpanKm({ ...planFrom(3, 2000, [[0, 0]]) }), 0);
    assert.deepEqual(planFrom(3, 2000, TEN).side, 7);
  });

  it("names each pin by its direction from the business and its state", () => {
    const texts = Object.fromEntries(PLAN_TEXT_KEYS.map((key) => [key, (en.app.grid as unknown as Record<string, string>)[key]])) as PlanTexts;
    assert.equal(pinLabel(texts, -3, 2, true), "Pin 3 north, 2 east, on");
    assert.equal(pinLabel(texts, 1, -4, false), "Pin 1 south, 4 west, off");
    assert.equal(pinLabel(texts, 0, 5, true), "Pin 5 east, on");
    const pt = Object.fromEntries(PLAN_TEXT_KEYS.map((key) => [key, (ptBR.app.grid as unknown as Record<string, string>)[key]])) as PlanTexts;
    assert.equal(pinLabel(pt, -3, 2, false), "Ponto 3 ao norte, 2 a leste, desligado");
  });
});

type RawItem = Record<string, unknown>;
const mapBody = (items: RawItem[]) => ({ status_code: 20000, tasks: [{ id: "t", status_code: 20000, result: [{ items }] }] });
const INFO_BODY = {
  status_code: 20000,
  tasks: [{ status_code: 20000, result: [{ items: [{ type: "google_business_info", title: "Padaria do Largo", place_id: "PL1", cid: "111", latitude: CENTER.latitude, longitude: CENTER.longitude }] }] }],
};

function stubDeps() {
  const seen = { debits: [] as number[], queued: [] as unknown[][], stored: [] as NewGridReading[] };
  const deps: DepsGrade = {
    agora: () => new Date("2026-12-16T12:00:00Z"),
    credentials: () => true,
    chamar: async () => ({ ok: true, corpo: INFO_BODY, costMicroUsd: 0, erro: null }),
    async queue(tasks) {
      seen.queued.push(tasks);
      return tasks.map(() => ({ ok: true, corpo: mapBody([{ type: "maps_search", rank_group: 2, title: "Padaria do Largo", cid: "111" }]), costMicroUsd: 600, erro: null }));
    },
    same: async () => null,
    storedCenter: async () => null,
    async debitar(_account, points, _reference, level) {
      seen.debits.push(points);
      return { ok: true, charged: gridCost(level, points) };
    },
    refund: async () => {},
    async gravar(reading) {
      seen.stored.push(reading);
      return { id: "new" };
    },
  };
  return { deps, seen };
}

const TARGET = { id: "p1", name: "Padaria do Largo", city: "Goiânia", placeId: "PL1", cid: "111" };
const REQUEST: GridInput = { accountId: "a1", alvo: TARGET, palavra: "padaria", tamanho: 7, chave: "key-12345678", idioma: "en" };

describe("running a shaped grid", () => {
  it("with nothing extra runs today's 7 × 7 at 1 km and charges for 49 pins", async () => {
    await withEnv(BILLING_ON, async () => {
      const { deps, seen } = stubDeps();
      assert.deepEqual(await runGrid(REQUEST, deps), { ok: true, id: "new", charged: 17, repetida: false });
      assert.deepEqual(seen.debits, [49]);
      assert.equal(seen.queued[0]!.length, 49);
      assert.deepEqual(seen.stored[0]!.pontos.map(({ latitude, longitude, row, column }) => ({ latitude, longitude, row, column })), gridPoints(CENTER, gridSize(7)!));
      assert.deepEqual([seen.stored[0]!.pins, seen.stored[0]!.spacing, seen.stored[0]!.tamanho], [null, 1000, 7]);
    });
  });

  it("searches only the active pins at the chosen spacing and charges for them at each level", async () => {
    const expected: Record<GridLevel, number> = { standard: 4, premium: 20, ultra: 40 };
    await withEnv(BILLING_ON, async () => {
      for (const level of ["standard", "premium", "ultra"] as const) {
        const { deps, seen } = stubDeps();
        const result = await runGrid({ ...REQUEST, level, pins: TEN, spacingKm: 2 }, deps);
        assert.deepEqual(result, { ok: true, id: "new", charged: expected[level], repetida: false }, level);
        assert.deepEqual(seen.debits, [10]);
        const reading = seen.stored[0]!;
        assert.deepEqual([reading.pins, reading.spacing, reading.tamanho, reading.pontos.length], [TEN, 2000, 7, 10]);
        assert.deepEqual(
          reading.pontos.map((p) => [p.row - 3, p.column - 3]),
          TEN.map(([row, column]) => [row, column]),
        );
        const tasks = seen.queued.flat() as Array<{ location_coordinate: string }>;
        assert.equal(tasks.length, 10);
        assert.ok(MAPS_QUEUE.post);
      }
    });
  });

  it("rounds the standard level once per grid and applies a running discount through the same quote", async () => {
    await withEnv(BILLING_ON, () => {
      assert.deepEqual([1, 2, 3, 4, 10, 37, 49, 225].map((n) => gridCost("standard", n)), [1, 1, 1, 2, 4, 13, 17, 75]);
      assert.deepEqual([1, 10, 37].map((n) => gridCost("premium", n)), [2, 20, 74]);
      assert.deepEqual([1, 10, 37].map((n) => gridCost("ultra", n)), [4, 40, 148]);
    });
    await withEnv(HALF_OFF, async () => {
      assert.deepEqual([1, 10, 37].map((n) => gridCost("standard", n)), [1, 2, 7]);
      assert.deepEqual([10, 37].map((n) => gridCost("premium", n)), [10, 37]);
      assert.deepEqual([10, 37].map((n) => gridCost("ultra", n)), [20, 74]);
      const { deps } = stubDeps();
      assert.equal(((await runGrid({ ...REQUEST, level: "premium", pins: TEN }, deps)) as { charged: number }).charged, 10);
    });
  });

  it("the level options quote the per-point rate in force, the same one the cost line charges", async () => {
    await withEnv(BILLING_ON, () => {
      assert.deepEqual(GRID_LEVEL_NAMES.map((level) => listLevelRate(level)), [{ credits: 1, points: 3 }, { credits: 2, points: 1 }, { credits: 4, points: 1 }]);
    });
    await withEnv(HALF_OFF, () => {
      assert.deepEqual(GRID_LEVEL_NAMES.map((level) => listLevelRate(level)), [{ credits: 1, points: 3 }, { credits: 1, points: 1 }, { credits: 2, points: 1 }]);
      assert.equal(gridCost("premium", 9), 9 * listLevelRate("premium").credits);
      assert.equal(gridCost("ultra", 9), 9 * listLevelRate("ultra").credits);
    });
  });

  it("ignores any cost the client sends and charges from the pins it validated", async () => {
    await withEnv(BILLING_ON, async () => {
      const { deps, seen } = stubDeps();
      const tampered = { ...REQUEST, pins: TEN, cost: 0, creditos: 0, charged: 0, credits: 1, tamanho: 3 } as GridInput;
      const result = await runGrid(tampered, deps);
      assert.deepEqual(result, { ok: true, id: "new", charged: 4, repetida: false });
      assert.deepEqual(seen.debits, [10]);
    });
  });

  it("refuses invalid pins or spacing without charging", async () => {
    for (const extra of [{ pins: [[0, 1]] }, { pins: [[0, 0], [0, 0]] }, { pins: [[0, 0], [9, 0]] }, { pins: [] }, { pins: "all" }, { spacingKm: 3 }, { spacingKm: "1" }]) {
      const { deps, seen } = stubDeps();
      assert.deepEqual(await runGrid({ ...REQUEST, ...extra }, deps), { ok: false, codigo: "invalido" }, JSON.stringify(extra));
      assert.deepEqual(seen.debits, []);
    }
  });
});

function customReading(ranks: Array<number | null>, competitors: Array<Array<number | null>> = []) {
  const size = gridSize(7)!;
  const cells = shapeCells({ size, pins: TEN });
  const points = latticePoints(CENTER, size, 2000, cells);
  const pontos: GridPoint[] = points.map((point, index) => ({ ...point, rank: ranks[index] ?? null }));
  return readingView({
    nome: "Padaria do Largo",
    leitura: {
      palavra: "padaria",
      tamanho: size,
      pins: TEN,
      spacing: 2000,
      pontos,
      concorrentes: competitors.map((ranks, i) => ({ key: `c${i}`, name: `Rival ${i}`, category: null, rating: null, reviews: null, ranks })),
      lidaEm: new Date("2026-12-10T15:00:00Z"),
    },
  });
}

const RANKS = [1, 2, 3, null, 1, 4, 12, null, 25, 2];
const SHARE_TEXTS = Object.fromEntries(SHARE_TEXT_KEYS.map((key) => [key, (en.app.gridShare as Record<string, string>)[key]])) as ShareTexts;
const AGENCY: ClientBrand = { name: "Pin Agency", color: "#7A1FA2", logoUrl: null, footer: null, showProduct: true };

function pdfText(pdf: Uint8Array): string {
  const raw = Buffer.from(pdf).toString("latin1");
  return [...raw.matchAll(/\(((?:[^()\\]|\\.)*)\) Tj/g)].map((match) => match[1]!.replace(/\\([0-7]{3})/g, (_, octal: string) => String.fromCharCode(parseInt(octal, 8))).replace(/\\(.)/g, "$1")).join("\n");
}

describe("a reading of a custom pin set", () => {
  it("counts only the measured pins in the summary and the top 3 share", () => {
    const vista = customReading(RANKS);
    assert.equal(vista.resumo.total, 10);
    assert.equal(vista.resumo.noTopo3, 5);
    assert.equal(vista.resumo.top3Percent, 50);
    assert.equal(vista.resumo.bands.fora, 3);
    assert.deepEqual(vista.resumo, gridSummary(vista.pontos, 7));
    assert.equal(vista.custom, true);
    assert.equal(vista.spacingKm, 2);
  });

  it("shows the pins it measured, no empty holes, and says how many pins and how far apart", () => {
    const html = renderToStaticMarkup(<GridScreen vista={customReading(RANKS, [[3, 3, 3, 3, 3, 3, 3, 3, 3, 3]])} texts={GRID_TEXTS_EN} />);
    assert.equal((html.match(/class="cx-grid-dot"/g) ?? []).length, 10);
    assert.match(html, /“padaria” at 10 pins, 2 km apart, searched/);
    assert.match(html, /5 of 10 pins/);
    assert.match(html, />50%</);
    assert.match(html, /grid-row:1;grid-column:7/);
    assert.equal((html.match(/<h1/g) ?? []).length, 1);
  });

  it("keeps the old sentence for a plain 1 km square", () => {
    const size = gridSize(3)!;
    const vista = readingView({ nome: "X", leitura: { palavra: "p", tamanho: size, pontos: gridPoints(CENTER, size).map((p) => ({ ...p, rank: 1 })), concorrentes: [], lidaEm: new Date() } });
    assert.equal(vista.custom, false);
    assert.match(renderToStaticMarkup(<GridScreen vista={vista} texts={GRID_TEXTS_EN} />), /“p” on a 3×3 grid, searched/);
  });

  it("opens on the shared link and in the PDF with the measured pins only", () => {
    const vista = customReading(RANKS, [[1, 1, 1, 1, 1, 1, 1, 1, 1, 1]]);
    const view = shareView(vista);
    assert.deepEqual([view.total, view.inTop3, view.top3Percent, view.points.length, view.custom], [10, 5, 50, 10, true]);
    const html = renderToStaticMarkup(<GridSharePage vista={vista} brand={AGENCY} texts={SHARE_TEXTS} lang="en" pdfHref="/p" />);
    assert.match(html, /“padaria” searched on Google Maps at 10 pins, 2 km apart/);
    assert.equal((html.match(/class="cx-grid-dot"/g) ?? []).length, 10);
    assert.match(html, /5 of 10 pins|5 of the 10 pins|5\/10|10 pins/);
    const pdf = pdfText(gridPdf(view, AGENCY, SHARE_TEXTS, "en", "10 December 2026"));
    assert.match(pdf, /“padaria” searched on Google Maps at 10 pins, 2 km apart|padaria.*10 pins, 2 km apart/);
    assert.match(pdf, /50%/);
    const portuguese = Object.fromEntries(SHARE_TEXT_KEYS.map((key) => [key, (ptBR.app.gridShare as Record<string, string>)[key]])) as ShareTexts;
    assert.match(renderToStaticMarkup(<GridSharePage vista={customReading(RANKS)} brand={AGENCY} texts={portuguese} lang="pt-BR" pdfHref="/p" />), /em 10 pontos, a 2 km um do outro/);
  });
});

describe("comparing readings", () => {
  const point = (day: number, nearAverage: number, shape: string): GridHistoryPoint => ({ readAt: new Date(Date.UTC(2026, 11, day)), source: "real", size: 7, average: nearAverage, nearAverage, inTop3: 0, inTop20: 0, total: 49, shape });

  it("trend compares the latest reading only with an earlier one of the same pins and spacing", () => {
    const plain = shapeKey(7, null, 1000);
    const custom = shapeKey(7, TEN, 1000);
    assert.equal(gridChange([point(1, 9, plain), point(2, 3, custom)]), null);
    assert.deepEqual(gridChange([point(1, 9, plain), point(2, 4, custom), point(3, 5, plain)]), { nearbyAverage: 4, noTopo3: 0 });
  });

  it("the monthly report compares a keyword only with an earlier month of the same pins and spacing", () => {
    const row = (day: number, nearAverage: number, shape: string) => ({ keyword: "padaria", size: 7, shape, nearAverage, inTop3: 1, total: 10, readAt: new Date(Date.UTC(2026, 10, day)) });
    const start = new Date(Date.UTC(2026, 10, 15));
    const end = new Date(Date.UTC(2026, 11, 1));
    const plain = shapeKey(7, null, 1000);
    const custom = shapeKey(7, TEN, 2000);
    assert.equal(gradeDoMes([row(20, 5, custom), row(2, 9, plain)], start, end)!.keywords[0]!.previous, null);
    assert.equal(gradeDoMes([row(20, 5, custom), row(2, 9, plain), row(1, 7, custom)], start, end)!.keywords[0]!.previous, 7);
  });
});

describe("account API", () => {
  const action = actionByName("run_grid")!;
  const invalid = (input: Record<string, unknown>) =>
    assert.throws(() => parseInput(action, input), (error: unknown) => error instanceof AccountApiError && error.status === 400 && error.code === "invalid_params", JSON.stringify(input));

  it("run_grid takes optional pins and spacing_km", () => {
    const parsed = parseInput(action, { keyword: "dentist", pins: TEN, spacing_km: 0.5 });
    assert.deepEqual(parsed.pins, TEN);
    assert.equal(parsed.spacing_km, 0.5);
    assert.equal(parseInput(action, { keyword: "dentist" }).pins, undefined);
    for (const spacing_km of [0.5, 1, 2, 5]) assert.equal(parseInput(action, { keyword: "d", spacing_km }).spacing_km, spacing_km);
  });

  it("run_grid refuses pins and spacing that do not fit, before running", () => {
    invalid({ keyword: "d", pins: [[0, 1]] });
    invalid({ keyword: "d", pins: [[0, 0], [0, 0]] });
    invalid({ keyword: "d", pins: [[0, 0], [8, 0]] });
    invalid({ keyword: "d", pins: [[0, 0], [1.5, 0]] });
    invalid({ keyword: "d", pins: [] });
    invalid({ keyword: "d", pins: [[0, 0, 1]] });
    invalid({ keyword: "d", pins: [...squareOffsets(15), [0, 0]] });
    invalid({ keyword: "d", spacing_km: 3 });
    invalid({ keyword: "d", spacing_km: "1" });
  });

  it("declares pins and spacing in run_grid's input and in get_grid's answer", () => {
    const input = inputJsonSchema(action) as { properties: Record<string, unknown>; required?: string[] };
    assert.ok(input.properties.pins);
    assert.ok(input.properties.spacing_km);
    assert.ok(!(input.required ?? []).includes("pins"));
    const output = outputJsonSchema(actionByName("get_grid")!) as { properties: Record<string, unknown>; required: string[] };
    assert.ok(output.properties.pins && output.properties.spacingKm);
    assert.ok(output.required.includes("pins") && output.required.includes("spacingKm"));
  });
});

describe("texts", () => {
  it("has the same grid and shared grid keys in the three languages, with no leftover placeholder names", () => {
    for (const namespace of ["grid", "gridShare"] as const) {
      const keys = (messages: typeof en) => Object.keys(messages.app[namespace]).sort();
      assert.deepEqual(keys(ptBR as typeof en), keys(en), namespace);
      assert.deepEqual(keys(es as typeof en), keys(en), namespace);
    }
    for (const key of [...PLAN_TEXT_KEYS, "sizeValue", "spacing", "spacingValue", "runPins", "runPin", "readingPins", "earlierPins", "nearbyNote"]) {
      assert.equal((en.app.grid as Record<string, unknown>)[key], (GRID_TEXTS_EN as Record<string, string>)[key], key);
    }
    for (const messages of [en, ptBR, es]) {
      const grid = messages.app.grid as unknown as Record<string, string>;
      for (const key of [...PLAN_TEXT_KEYS, "spacing", "runPins", "runPin", "runAgain", "nextTitle", "nextLede", "earlierPins", "readingPins"]) assert.ok(grid[key], key);
      assert.ok((messages.app.gridShare as Record<string, string>).readingPins);
    }
  });
});

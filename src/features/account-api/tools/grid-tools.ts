import "server-only";

import { z } from "zod";

import { mainBusinessId } from "@/features/businesses/main-id";
import { regularPrice, unitsPerPrice } from "@/features/gbp/prices";
import { gridMetrics, roundMetric, type GridMetrics } from "@/features/grid/metrics";
import { cellOffsets, DEFAULT_LEVEL, GRID_LEVELS, gridSummary as summarizeGrid, LATTICE_REACH, LEVEL_DEPTH, PIN_LIMIT, radiusKm, spacingKm, SPACING_METERS, top3Percent } from "@/features/grid/model";
import { gridLinks } from "@/features/grid/share/share-links";
import { createGridShare, gridAccess, revokeGridShare } from "@/features/grid/share/share-store";
import { readGridState, runProfileGrid } from "@/features/grid/store";
import { publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { failure } from "@/features/account-api/failures";
import { charge, gridCenterInput, idempotencyKey, isoDate, keyOf, profileId, profileOrMain, profileRef, unwrap } from "@/features/account-api/shared";

const gridLevelOutput = z.enum(GRID_LEVELS).describe("Reading level: standard and premium read the top 20 per pin, ultra reads the top 100.");

const coordinate = z.object({ latitude: z.number(), longitude: z.number() });

const gridCenterOutput = coordinate.nullable().describe("Where the pins were laid out when the grid centre was moved away from the business. null when the grid is centred on the business.");

const namedMetrics = {
  depth: z.number().describe("Ranks searched at each pin: 20 at standard and premium, 100 at ultra."),
  arp: z.number().nullable().describe("ARP, average rank position: the average rank over the pins where the business ranks within depth. null when it ranks at no pin."),
  atrp: z.number().describe("ATRP, average total rank position: the average rank over every pin, where a pin outside depth counts as depth + 1 (21 at standard and premium, 101 at ultra)."),
  solv: z.number().describe("SoLV, share of local voice: the share of pins where the business is in the top 3, 0 to 100."),
};

function metricsOutput(metrics: GridMetrics) {
  return { depth: metrics.depth, arp: roundMetric(metrics.arp), atrp: roundMetric(metrics.atrp), solv: metrics.solv };
}

const gridSummary = z.object({
  id: z.string(),
  keyword: z.string(),
  size: z.number().describe("Pins per side."),
  level: gridLevelOutput,
  nearbyAverage: z.number().describe("Average rank of the pins closest to the business."),
  inTop3: z.number().describe("Pins where the business is in the top 3."),
  total: z.number().describe("Pins in the grid."),
  top3Percent: z.number().describe("Share of the pins where the business is in the top 3, 0 to 100."),
  ...namedMetrics,
  gridCenter: gridCenterOutput,
  readAt: isoDate,
});

const listGrids = defineAction({
  name: "list_grids",
  description: "The latest rank grids of a profile: keyword, size, level, nearby average rank, pins in the top 3, and ARP, ATRP and SoLV.",
  scope: "read",
  method: "GET",
  path: "/grids",
  input: z.object({ profile_id: profileId }),
  output: z.object({ profile: profileRef, grids: z.array(gridSummary) }),
  async run({ accountId }, args) {
    const state = await readGridState(accountId, null, await profileOrMain(accountId, args));
    return {
      profile: state.profile ? { id: state.profile.id, name: state.profile.name } : null,
      grids: state.previous.map((g) => ({
        id: g.id,
        keyword: g.keyword,
        size: g.size,
        level: g.level,
        nearbyAverage: g.nearAverage,
        inTop3: g.inTop3,
        total: g.total,
        top3Percent: top3Percent(g.inTop3, g.total),
        ...metricsOutput(g.metrics),
        gridCenter: g.gridCenter,
        readAt: g.readAt.toISOString(),
      })),
    };
  },
});

const getGrid = defineAction({
  name: "get_grid",
  description: "One rank grid of any profile of the account, with its level and every pin (latitude, longitude, rank or null when outside the top 20, or outside the top 100 at the ultra level) and the competitors found around the profile.",
  scope: "read",
  method: "GET",
  path: "/grids/{id}",
  input: z.object({ id: z.string().min(1).max(64).describe("Grid id from list_grids or run_grid.") }),
  output: z.object({
    id: z.string(),
    profileId: z.string(),
    profileName: z.string().describe("Name of the business."),
    keyword: z.string(),
    size: z.number(),
    radiusKm: z.number().describe("Distance from the grid centre to the outermost row or column of pins, in km. A 15 x 15 grid with pins 1 km apart has a 7 km radius."),
    level: gridLevelOutput,
    center: coordinate.describe("Position of the business on the map."),
    gridCenter: gridCenterOutput,
    credits: z.number().describe("Credits this grid cost."),
    readAt: isoDate,
    average: z.number().describe("Average rank over every pin. A pin outside the top 20 counts as 21."),
    nearbyAverage: z.number().describe("Average rank of the pins closest to the business."),
    inTop3: z.number().describe("Pins where the business is in the top 3."),
    total: z.number().describe("Pins in the grid."),
    top3Percent: z.number().describe("Share of the pins where the business is in the top 3, 0 to 100."),
    ...namedMetrics,
    pins: z.array(z.tuple([z.number(), z.number()])).nullable().describe("Measured pins as [row, col] offsets from the business: row below 0 is north, above 0 south; col below 0 is west, above 0 east. null for an even size, which has no centre pin and measured the full size x size square."),
    spacingKm: z.number().describe("Distance between neighbouring pins, in km."),
    points: z.array(z.object({ row: z.number(), column: z.number(), latitude: z.number(), longitude: z.number(), rank: z.number().nullable().describe("null when outside the top 20, or outside the top 100 at the ultra level.") })),
    competitors: z.array(
      z.object({ key: z.string(), name: z.string(), category: z.string().nullable(), rating: z.number().nullable(), reviews: z.number().nullable(), ranks: z.array(z.number().nullable()).describe("Rank at each pin, in the order of points.") }),
    ),
  }),
  async run({ accountId }, args) {
    const owner = await db.gridReading.findFirst({ where: { id: String(args.id), accountId }, select: { profileId: true } });
    if (!owner) throw failure({ ok: false, codigo: "nao_achou" });
    const { leitura: grid, profile } = await readGridState(accountId, String(args.id), owner.profileId);
    if (!profile || !grid || grid.id !== args.id) throw failure({ ok: false, codigo: "nao_achou" });
    const summary = summarizeGrid(grid.pontos, grid.tamanho);
    return {
      id: grid.id,
      profileId: owner.profileId,
      profileName: profile.name,
      keyword: grid.palavra,
      size: grid.tamanho,
      radiusKm: radiusKm(grid.pontos, grid.tamanho, grid.spacing),
      level: grid.level,
      center: grid.center,
      gridCenter: grid.gridCenter,
      credits: grid.creditos,
      readAt: grid.lidaEm.toISOString(),
      average: summary.media,
      nearbyAverage: summary.nearbyAverage,
      inTop3: summary.noTopo3,
      total: summary.total,
      top3Percent: summary.top3Percent,
      ...metricsOutput(gridMetrics(grid.pontos, LEVEL_DEPTH[grid.level])),
      pins: cellOffsets(grid.pontos, grid.tamanho)?.map(([row, col]): [number, number] => [row, col]) ?? null,
      spacingKm: spacingKm(grid.spacing),
      points: grid.pontos.map((p) => ({ row: p.row, column: p.column, latitude: p.latitude, longitude: p.longitude, rank: p.rank })),
      competitors: grid.concorrentes.map((c) => ({ key: c.key, name: c.name, category: c.category, rating: c.rating, reviews: c.reviews, ranks: c.ranks })),
    };
  },
});

const gridLink = z.object({
  id: z.string(),
  shared: z.boolean().describe("true while the public link works."),
  pageUrl: z.string().nullable().describe("Public page anyone with the link opens without signing in. null when the grid is not shared."),
  pdfUrl: z.string().nullable().describe("PDF of the shared grid. null when the grid is not shared."),
});

async function gridLinkView(id: string, token: string | null) {
  const links = token ? gridLinks(await publicUrl(), token) : null;
  return { id, shared: links !== null, pageUrl: links?.page ?? null, pdfUrl: links?.pdf ?? null };
}

const gridId = z.string().min(1).max(64).describe("Grid id from list_grids or run_grid.");

const getGridLink = defineAction({
  name: "get_grid_link",
  description: "The public share link of one rank grid, when it has one: the page a prospect opens without signing in, and its PDF.",
  scope: "read",
  method: "GET",
  path: "/grids/{id}/link",
  input: z.object({ id: gridId }),
  output: gridLink,
  async run({ accountId }, args) {
    const grid = await gridAccess(accountId, String(args.id));
    if (!grid) throw failure({ ok: false, codigo: "nao_achou" });
    return gridLinkView(String(args.id), grid.token);
  },
});

const createGridLinkAction = defineAction({
  name: "create_grid_link",
  description: "Create the public share link of one rank grid: a page with the map, the average rank, the top 3 share and the businesses ahead, under the account's brand. Free. A grid that is already shared keeps its link.",
  scope: "write",
  method: "POST",
  path: "/grids/{id}/link",
  idempotency: "replay",
  input: z.object({ id: gridId, idempotency_key: idempotencyKey }),
  output: gridLink,
  async run({ accountId }, args) {
    const token = await createGridShare(accountId, String(args.id));
    if (!token) throw failure({ ok: false, codigo: "nao_achou" });
    return gridLinkView(String(args.id), token);
  },
});

const revokeGridLinkAction = defineAction({
  name: "revoke_grid_link",
  description: "Turn off the public share link of one rank grid. The old link answers 404 from then on; creating a link again gives a new address. Free.",
  scope: "write",
  method: "POST",
  path: "/grids/{id}/link/revoke",
  destructive: true,
  input: z.object({ id: gridId }),
  output: gridLink,
  async run({ accountId }, args) {
    if (!(await revokeGridShare(accountId, String(args.id)))) throw failure({ ok: false, codigo: "nao_achou" });
    return gridLinkView(String(args.id), null);
  },
});

const pinOffset = z.number().int().min(-LATTICE_REACH).max(LATTICE_REACH);

const gridPins = z
  .array(z.tuple([pinOffset, pinOffset]))
  .min(1)
  .max(PIN_LIMIT)
  .refine((pins) => new Set(pins.map(([row, col]) => `${row},${col}`)).size === pins.length, "pins has a repeated pin.")
  .refine((pins) => pins.some(([row, col]) => row === 0 && col === 0), "pins must include the centre [0, 0].");

const runGridAction = defineAction({
  name: "run_grid",
  description: `Run a rank grid for a keyword. First tell the person the cost in credits and wait for a yes. A grid has size x size pins, or only the pins you list in pins. A 7 km radius is size 15 with spacing_km 1: ${PIN_LIMIT} pins, ${priceOf("gradePonto", PIN_LIMIT)} at the standard level. Standard costs ${priceOf("gradePonto", unitsPerPrice("gradePonto"))} for every ${unitsPerPrice("gradePonto")} pins, rounded up once per grid (7 x 7 costs ${regularPrice("gradePonto", 49)}); premium costs ${priceOf("gradePontoPremium")} per pin and ultra ${regularPrice("gradePontoUltra")}. ${PRICE_NOTE} Standard takes from 20 seconds to a few minutes; premium and ultra take seconds. Returns the grid id; read it with get_grid.`,
  scope: "run",
  method: "POST",
  path: "/grids",
  idempotency: "native",
  input: z.object({
    keyword: z.string().min(1).max(80),
    size: z.coerce.number().int().min(3).max(15).default(7).describe("Pins per side, 3 to 15. For a radius in km, size = 2 x radius / spacing_km + 1. Above a 7 km radius, use a wider spacing_km."),
    language: z.string().regex(/^[a-z]{2}$/).default("en").describe("Two-letter search language."),
    level: z.enum(GRID_LEVELS).default(DEFAULT_LEVEL).describe("Reading level: standard is queued and reads the top 20 per pin, premium reads the top 20 in seconds, ultra reads the top 100 in seconds."),
    pins: gridPins.optional().describe(`Pins to measure, as [row, col] offsets from the business, each from -${LATTICE_REACH} to ${LATTICE_REACH}: row below 0 is north, col above 0 is east. Must include [0, 0], no repeats, 1 to ${PIN_LIMIT} pins. When given, size is ignored and the cost follows the number of pins. Leave it out for the full size x size square.`),
    spacing_km: z.literal(SPACING_METERS.map((meters) => meters / 1000)).optional().describe("Distance between neighbouring pins in km: 0.5, 1, 2 or 5. Defaults to 1."),
    center: gridCenterInput.optional(),
    profile_id: profileId,
    idempotency_key: idempotencyKey,
  }),
  output: z.object({ id: z.string().describe("Grid id for get_grid."), ...charge }),
  async run({ accountId }, args) {
    const request = { palavra: String(args.keyword), tamanho: Number(args.size), chave: keyOf(args), idioma: String(args.language), level: args.level, pins: args.pins, spacingKm: args.spacing_km, center: args.center };
    const result = await runProfileGrid(accountId, typeof args.profile_id === "string" ? args.profile_id : await mainBusinessId(accountId), { ...request, trackingId: null });
    const done = unwrap(result);
    return { id: done.id, creditsCharged: done.charged, repeated: done.repetida };
  },
});

export const GRID_ACTIONS: AccountAction[] = [listGrids, getGrid, getGridLink, createGridLinkAction, revokeGridLinkAction, runGridAction];

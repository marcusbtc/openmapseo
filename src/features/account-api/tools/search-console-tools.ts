import "server-only";

import { z } from "zod";

import { searchConsoleState } from "@/platform/google-business/search-console";
import type { ScData } from "@/platform/google-business/search-console-api";

import { defineAction } from "@/features/account-api/action";
import { accountProfile, CONNECTION_STATES, googleConnection, profileId } from "@/features/account-api/shared";

const searchTotals = z.object({ clicks: z.number(), impressions: z.number(), ctr: z.number().describe("Clicks divided by impressions, 0 to 1."), position: z.number().describe("Average position.") });

const HIGHLIGHT = { pouco_clique: "few_clicks", perdeu_posicao: "lost_position" } as const;

function searchConsoleView(d: ScData) {
  const totalsOf = (t: ScData["totals"]) => ({ clicks: t.cliques, impressions: t.impressions, ctr: t.ctr, position: t.posicao });
  return {
    property: d.property,
    period: { from: d.periodo.inicio, to: d.periodo.fim },
    totals: totalsOf(d.totals),
    previous: totalsOf(d.anterior),
    weeks: d.weeks.map((w) => ({ from: w.inicio, clicks: w.cliques, impressions: w.impressions })),
    searches: d.buscas.map((b) => ({ search: b.busca, clicks: b.cliques, impressions: b.impressions, ctr: b.ctr, position: b.posicao, positionBefore: b.positionBefore })),
    pages: d.paginas.map((p) => ({ page: p.pagina, clicks: p.cliques, impressions: p.impressions, position: p.posicao })),
    pagesWithImpressions: d.pagesWithImpressions,
    highlights: d.highlights.map((h) => ({ search: h.busca, kind: HIGHLIGHT[h.tipo], impressions: h.impressions, ctr: h.ctr, position: h.posicao, positionBefore: h.positionBefore })),
  };
}

export const getSearchConsole = defineAction({
  name: "get_search_console",
  description: "Search Console data for a profile's website: clicks, impressions, top searches and pages. Needs Google Business connected with Search Console access.",
  scope: "read",
  method: "GET",
  path: "/search-console",
  input: z.object({ profile_id: profileId }),
  output: z.object({
    connection: z.enum([...CONNECTION_STATES, "no_property", "no_website", "missing_permission"]),
    site: z.string().nullable(),
    properties: z.array(z.string()).optional().describe("Search Console properties of the Google account. Only sent when connection is no_property."),
    data: z
      .object({
        property: z.string(),
        period: z.object({ from: z.string(), to: z.string() }),
        totals: searchTotals,
        previous: searchTotals,
        weeks: z.array(z.object({ from: z.string(), clicks: z.number(), impressions: z.number() })),
        searches: z.array(z.object({ search: z.string(), clicks: z.number(), impressions: z.number(), ctr: z.number(), position: z.number(), positionBefore: z.number().nullable() })),
        pages: z.array(z.object({ page: z.string(), clicks: z.number(), impressions: z.number(), position: z.number() })),
        pagesWithImpressions: z.number(),
        highlights: z.array(z.object({ search: z.string(), kind: z.enum(["few_clicks", "lost_position"]), impressions: z.number(), ctr: z.number(), position: z.number(), positionBefore: z.number().nullable() })),
      })
      .nullable()
      .describe("null unless connection is connected."),
  }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const state = await searchConsoleState(accountId, profile.site);
    const connected = googleConnection(state);
    if (state.tipo === "conectado") return { connection: connected, site: profile.site, data: searchConsoleView(state.dados) };
    if (state.tipo === "sem_propriedade") return { connection: "no_property" as const, site: state.site, properties: state.properties, data: null };
    return { connection: state.tipo === "sem_site" ? ("no_website" as const) : state.tipo === "sem_escopo" ? ("missing_permission" as const) : connected, site: profile.site, data: null };
  },
});

import "server-only";

import { z } from "zod";

import { readLocations } from "@/features/agency/locations-store";
import { listConnections } from "@/features/connections/accounts";
import { reviewCard } from "@/features/extension/target";
import { readPanel } from "@/features/gbp/record";
import { readLatestReading } from "@/features/health/store";
import { readHome } from "@/features/home/data";
import { listingState } from "@/platform/google-business/google-listing";
import { DAYS } from "@/platform/google-business/listing";
import { insightsState } from "@/platform/google-business/performance";
import { readInsightsPeriod, PERIODS, type Totals } from "@/platform/google-business/performance-api";
import type { InsightsWithHistory } from "@/features/insights/history-store";
import { searchConsoleState } from "@/platform/google-business/search-console";
import type { ScData } from "@/platform/google-business/search-console-api";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { healthData } from "./health-tools";
import { history, historyView, searchTermTrends, trendsView } from "@/features/account-api/insights-views";
import { accountProfile, checkGoogleProfile, CONNECTION_STATES, fail, googleConnection, googleProfileId, isoDate, language, profileId } from "@/features/account-api/shared";

const rating = (hundredths: number | null) => (hundredths === null ? null : hundredths / 100);

const HEALTH_GROUP = { info: "info", fotos: "photos", horario: "hours", servicos: "services" } as const;
const HEALTH_GROUP_NAMES = ["info", "photos", "hours", "services"] as const;

const connection = z.enum(CONNECTION_STATES).describe("State of the Google Business connection.");
const location = z.string().nullable().describe("Name of the connected Google business.");

const getProfile = defineAction({
  name: "get_profile",
  description: "One business profile in full: address, phone, website, categories, Google ids, rating, and the latest health reading with the public data read from Google.",
  scope: "read",
  method: "GET",
  path: "/profiles/{id}",
  input: z.object({ id: z.string().min(1).max(64).describe("Profile id from list_profiles.") }),
  output: z.object({
    id: z.string(),
    name: z.string(),
    city: z.string().nullable(),
    address: z.string().nullable(),
    phone: z.string().nullable(),
    website: z.string().nullable(),
    category: z.string().nullable(),
    additionalCategories: z.array(z.string()),
    placeId: z.string().nullable(),
    cid: z.string().nullable(),
    mapsLink: z.string().nullable(),
    claimed: z.boolean().nullable(),
    rating: z.number().nullable(),
    reviewCount: z.number().nullable(),
    main: z.boolean().describe("true for the profile used when profile_id is omitted."),
    updatedAt: isoDate,
    latestHealth: z.object({ readAt: isoDate, score: z.number(), readings: z.number().describe("Health readings stored for this profile."), data: healthData }).nullable(),
  }),
  async run({ accountId }, args) {
    const profile = (await readPanel(accountId)).perfis.find((p) => p.id === args.id);
    if (!profile) return fail("sem_perfil");
    const reading = await readLatestReading(accountId, profile.id);
    return {
      id: profile.id,
      name: profile.nome,
      city: profile.cidade,
      address: profile.endereco,
      phone: profile.telefone,
      website: profile.site,
      category: profile.categoria,
      additionalCategories: profile.categoriasAdicionais,
      placeId: profile.placeId,
      cid: profile.cid,
      mapsLink: profile.linkMaps,
      claimed: profile.reivindicado,
      rating: rating(profile.notaCentesimos),
      reviewCount: profile.totalAvaliacoes,
      main: profile.favorite,
      updatedAt: profile.atualizadaEm.toISOString(),
      latestHealth: reading ? { readAt: reading.readAt.toISOString(), score: reading.nota, readings: reading.total, data: reading.profile } : null,
    };
  },
});

const listLocations = defineAction({
  name: "list_locations",
  description: "Every location of the account with its Google group, rating, review count, health score, how many health items are ready, and the team members assigned to it.",
  scope: "read",
  method: "GET",
  path: "/locations",
  input: z.object({}),
  output: z.object({
    locations: z.array(
      z.object({
        id: z.string().describe("Profile id. Pass it as profile_id."),
        name: z.string(),
        city: z.string().nullable(),
        category: z.string().nullable(),
        group: z.string().nullable().describe("Google Business account or location group."),
        main: z.boolean(),
        rating: z.number().nullable(),
        reviewCount: z.number().nullable(),
        healthScore: z.number().nullable(),
        readyItems: z.number().nullable(),
        totalItems: z.number().nullable(),
        healthReadAt: isoDate.nullable(),
        owners: z.array(z.string()).describe("Names of the team members assigned to the location."),
      }),
    ),
  }),
  async run({ accountId }) {
    const rows = await readLocations(accountId, true);
    return {
      locations: rows.map((row) => ({
        id: row.id,
        name: row.nome,
        city: row.cidade,
        category: row.categoria,
        group: row.grupo,
        main: row.principal,
        rating: row.nota,
        reviewCount: row.avaliacoes,
        healthScore: row.saude,
        readyItems: row.prontos,
        totalItems: row.total,
        healthReadAt: row.lidaEm ? row.lidaEm.toISOString() : null,
        owners: row.owners,
      })),
    };
  },
});

const getOverview = defineAction({
  name: "get_overview",
  description: "The Home screen in one call: the balance, whether Google Business Profile is connected, and each profile with rating and latest health score by group.",
  scope: "read",
  method: "GET",
  path: "/overview",
  input: z.object({}),
  output: z.object({
    balance: z.number(),
    googleConnected: z.boolean(),
    profiles: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        city: z.string().nullable(),
        category: z.string().nullable(),
        main: z.boolean(),
        rating: z.number().nullable(),
        reviewCount: z.number().nullable(),
        health: z
          .object({ score: z.number(), readyItems: z.number(), totalItems: z.number(), readAt: isoDate, groups: z.array(z.object({ group: z.enum(HEALTH_GROUP_NAMES), score: z.number() })) })
          .nullable(),
      }),
    ),
  }),
  async run({ accountId }) {
    const home = await readHome(accountId);
    return {
      balance: home.saldo,
      googleConnected: home.comGoogle,
      profiles: home.perfis.map((p) => ({
        id: p.id,
        name: p.nome,
        city: p.cidade,
        category: p.categoria,
        main: p.favorite,
        rating: p.nota,
        reviewCount: p.avaliacoes,
        health: p.saude
          ? { score: p.saude.nota, readyItems: p.saude.prontos, totalItems: p.saude.total, readAt: p.saude.lidaEm.toISOString(), groups: p.saude.groups.map((g) => ({ group: HEALTH_GROUP[g.grupo], score: g.nota })) }
          : null,
      })),
    };
  },
});

const getGoogleListing = defineAction({
  name: "get_google_listing",
  description: "The connected Google Business listing read live from Google: title, description, opening hours, services and category. Needs Google Business connected. Works on the business connected to the account.",
  scope: "read",
  method: "GET",
  path: "/google-listing",
  input: z.object({ language, profile_id: googleProfileId }),
  output: z.object({
    connection,
    location,
    listing: z
      .object({
        title: z.string(),
        description: z.string(),
        category: z.string().nullable(),
        hours: z.array(z.object({ day: z.enum(DAYS), opens: z.string().describe("HH:MM."), closes: z.string().describe("HH:MM.") })),
        services: z.array(z.object({ name: z.string(), description: z.string() })),
        structuredServices: z.number().describe("Services Google keeps in its own catalogue, not listed in services."),
        servicesEditable: z.boolean(),
        mapsLink: z.string().nullable(),
      })
      .nullable()
      .describe("null unless connection is connected."),
  }),
  async run({ accountId }, args) {
    await checkGoogleProfile(accountId, args);
    const state = await listingState(accountId, String(args.language));
    const connected = googleConnection(state);
    if (state.tipo !== "conectado") return { connection: connected, location: "local" in state ? state.local : null, listing: null };
    const listing = state.ficha;
    return {
      connection: connected,
      location: state.local,
      listing: {
        title: listing.titulo,
        description: listing.descricao,
        category: listing.categoria,
        hours: listing.horario.map((p) => ({ day: p.dia, opens: p.abre, closes: p.fecha })),
        services: listing.servicos.map((s) => ({ name: s.nome, description: s.descricao })),
        structuredServices: listing.estruturados,
        servicesEditable: listing.canServices,
        mapsLink: listing.linkMaps,
      },
    };
  },
});

export const insightsTotals = z.object({
  views: z.number(),
  searchMobile: z.number(),
  searchDesktop: z.number(),
  mapsMobile: z.number(),
  mapsDesktop: z.number(),
  search: z.number(),
  maps: z.number(),
  mobile: z.number(),
  desktop: z.number(),
  calls: z.number(),
  directions: z.number(),
  websiteClicks: z.number(),
  messages: z.number(),
  bookings: z.number(),
  actions: z.number().describe("Calls, directions, website clicks, messages and bookings together."),
});

export function totalsView(t: Totals) {
  return {
    views: t.vistas,
    searchMobile: t.buscaCelular,
    searchDesktop: t.buscaComputador,
    mapsMobile: t.mapsCelular,
    mapsDesktop: t.mapsComputador,
    search: t.busca,
    maps: t.maps,
    mobile: t.celular,
    desktop: t.computador,
    calls: t.ligacoes,
    directions: t.rotas,
    websiteClicks: t.site,
    messages: t.mensagens,
    bookings: t.reservas,
    actions: t.acoes,
  };
}

function insightsView(i: InsightsWithHistory) {
  return {
    days: i.dias,
    from: i.inicio,
    to: i.fim,
    current: totalsView(i.atual),
    previous: totalsView(i.anterior),
    series: i.serie.map((s) => ({ from: s.inicio, views: s.vistas, actions: s.acoes, searchMobile: s.origins.buscaCelular, searchDesktop: s.origins.buscaComputador, mapsMobile: s.origins.mapsCelular, mapsDesktop: s.origins.mapsComputador })),
    searchTerms: i.termos.map((t) => ({ term: t.termo, impressions: t.valor, below: t.below })),
    searchTermMonths: { from: i.termMonths.de, to: i.termMonths.ate },
    empty: i.vazio,
    history: historyView(i.history),
    searchTermTrends: trendsView(i.trends),
  };
}

const getProfileInsights = defineAction({
  name: "get_profile_insights",
  description: "Google Business performance of the connected business: views, searches, calls, direction requests, website clicks and bookings for the period, compared with the period before. Needs Google Business connected. Works on the business connected to the account. Every day read is stored, so 365 and 545 days (12 and 18 months) also count days Google no longer keeps; history says where the stored data starts. searchTermTrends compares the last 3 full months with the 3 before.",
  scope: "read",
  method: "GET",
  path: "/insights",
  input: z.object({
    days: z.coerce
      .number()
      .int()
      .refine((value) => (PERIODS as readonly number[]).includes(value), { message: `days must be ${PERIODS.slice(0, -1).join(", ")} or ${PERIODS.at(-1)}` })
      .default(30)
      .meta({ enum: [...PERIODS] })
      .describe(`Period in days: 30 days, or 3, 6, 12 and 18 months. Only ${PERIODS.slice(0, -1).join(", ")} or ${PERIODS.at(-1)} is accepted.`),
    profile_id: googleProfileId,
  }),
  output: z.object({
    connection,
    location,
    insights: z
      .object({
        days: z.number(),
        from: z.string().describe("First day of the period, YYYY-MM-DD."),
        to: z.string().describe("Last day of the period, YYYY-MM-DD."),
        current: insightsTotals,
        previous: insightsTotals.describe("The same length of time right before the period."),
        series: z.array(z.object({ from: z.string(), views: z.number(), actions: z.number(), searchMobile: z.number(), searchDesktop: z.number(), mapsMobile: z.number(), mapsDesktop: z.number() })),
        searchTerms: z.array(z.object({ term: z.string(), impressions: z.number().nullable(), below: z.number().nullable().describe("Google only says the term had fewer impressions than this.") })),
        searchTermMonths: z.object({ from: z.string(), to: z.string() }),
        empty: z.boolean().describe("true when Google returned no data for the period."),
        history,
        searchTermTrends,
      })
      .nullable()
      .describe("null unless connection is connected."),
  }),
  async run({ accountId }, args) {
    await checkGoogleProfile(accountId, args);
    const state = await insightsState(accountId, readInsightsPeriod(args.days));
    const connected = googleConnection(state);
    if (state.tipo !== "conectado") return { connection: connected, location: "local" in state ? state.local : null, insights: null };
    return { connection: connected, location: state.local, insights: insightsView(state.insights) };
  },
});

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

const getSearchConsole = defineAction({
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

const listConnectionsAction = defineAction({
  name: "list_connections",
  description: "The Google Business connection of the account: connected Google account, when it was last verified, and how many of its businesses are in use. Never returns tokens.",
  scope: "read",
  method: "GET",
  path: "/connections",
  input: z.object({}),
  output: z.object({
    connections: z.array(
      z.object({
        network: z.literal("google_business"),
        accountName: z.string().nullable(),
        expiresAt: isoDate.nullable(),
        verifiedAt: isoDate.nullable(),
        viaOAuth: z.boolean(),
        renewsItself: z.boolean(),
        businesses: z.object({ total: z.number(), inUse: z.number() }).nullable(),
      }),
    ),
  }),
  async run({ accountId }) {
    const connections = await listConnections(accountId);
    return {
      connections: connections.map((c) => ({
        network: "google_business" as const,
        accountName: c.accountName,
        expiresAt: c.expiresAt,
        verifiedAt: c.verifiedAt,
        viaOAuth: c.viaOAuth,
        renewsItself: c.renewsItself,
        businesses: c.businesses ? { total: c.businesses.total, inUse: c.businesses.usedItems } : null,
      })),
    };
  },
});

const getReviewCard = defineAction({
  name: "get_review_card",
  description: "The link customers open to write a Google review for a profile, and a QR code of it as SVG. Free.",
  scope: "read",
  method: "GET",
  path: "/review-card",
  input: z.object({ profile_id: profileId }),
  output: z.object({ profile: z.object({ id: z.string(), name: z.string() }), link: z.string(), qrSvg: z.string().describe("The QR code as an SVG document.") }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const card = await reviewCard({ mode: null, placeId: profile.placeId, cid: null, featureId: null, keyword: null, latitude: null, longitude: null, name: profile.name, hotel: false, limit: null });
    if (!card) return fail("sem_place_id");
    return { profile: { id: profile.id, name: profile.name }, link: card.link, qrSvg: card.svg };
  },
});

export const PROFILE_ACTIONS: AccountAction[] = [getProfile, listLocations, getOverview, getGoogleListing, getProfileInsights, getSearchConsole, listConnectionsAction, getReviewCard];

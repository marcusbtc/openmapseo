import "server-only";

import { z } from "zod";

import { checkoutQr } from "@/features/billing/stripe/checkout-qr";
import { MONTHLY_PLANS, PAY_AS_YOU_GO, paygCredits, planById, readPaygAmount } from "@/features/billing/offer";
import { checkoutTotalCents, feePercent } from "@/features/billing/stripe/fee";
import { cancelSubscriptionAtPeriodEnd, createOfferCheckout, type CheckoutOffer } from "@/features/billing/stripe/offer-checkout";
import { currentSubscription } from "@/features/billing/stripe/subscription-store";
import type { CheckOutcome } from "@/features/citations/check";
import { readCitationsState, verifyAccountCitations } from "@/features/citations/store";
import type { CompetitorsReading } from "@/features/competitors/model";
import { readCompetitorsState, searchAccountCompetitors } from "@/features/competitors/store";
import { activeDiscount } from "@/features/billing/discount";
import { isBillingOn } from "@/features/billing/mode";
import { listPrice, quote, regularPrice, unitsPerPrice, type PriceItem } from "@/features/gbp/prices";
import { gridMetrics, roundMetric, type GridMetrics } from "@/features/grid/metrics";
import { cellOffsets, DEFAULT_LEVEL, GRID_LEVELS, gridSummary as summarizeGrid, LATTICE_REACH, LEVEL_DEPTH, PIN_LIMIT, spacingKm, SPACING_METERS, top3Percent } from "@/features/grid/model";
import { gridLinks } from "@/features/grid/share-links";
import { createGridShare, gridAccess, revokeGridShare } from "@/features/grid/share-store";
import { readGridState, runAccountGrid, runProfileGrid } from "@/features/grid/store";
import { readHealthState, readAccountProfile, readProfileById } from "@/features/health/store";
import { executeSearch, listSearches, readSearch } from "@/features/leads/run";
import { publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";

import { readMonth, readTimeZone } from "@/features/credit-history/model";
import { listCreditMovements } from "@/features/credit-history/store";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { keyOwner, requireBillingManager } from "@/features/account-api/owner";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { AccountApiError, failure } from "@/features/account-api/failures";
import { MOVEMENT_TYPE_LIST, movementItemName, movementTypeName, PRICE_NAME_LIST, priceList, priceUnitList } from "@/features/account-api/price-names";
import { gridCenterInput, idempotencyKey, isoDate, keyOf, leadSearchKey, pageOffset, profileId, profileIdOf, profileRef, unwrap } from "@/features/account-api/shared";

const charge = { creditsCharged: z.number().describe("Credits taken by this call. 0 when the idempotency_key was already used."), repeated: z.boolean().describe("true when this idempotency_key was used before and nothing was charged.") };

const priceFields = () => z.object(Object.fromEntries(PRICE_NAME_LIST.map((name) => [name, z.number()])) as Record<(typeof PRICE_NAME_LIST)[number], z.ZodNumber>);
const pricesOutput = priceFields().describe("Credits that every priced item costs for the number of units in priceUnits, with any running discount applied.");
const priceUnitsOutput = priceFields().describe("Units that the price of each item pays for. It is 1 except for gridPoint, which is 3: a standard grid costs 1 credit for every 3 pins, rounded up once per grid.");
const regularPricesOutput = priceFields().describe("Credits per unit of every priced item without a discount. Equal to prices when no discount is running.");

function regularQuote(item: PriceItem): number {
  return isBillingOn() ? regularPrice(item) : 0;
}

const getCredits = defineAction({
  name: "get_credits",
  description: "The balance, the last 20 credit movements, and the full price list: what every priced item costs in credits and how many units that price pays for. While a discount is running, prices has the price in force, regularPrices the price without it, and discount says the percent and the last day. A discount applies to the total of a read and rounds up, so a read of several units can cost less than the units times the unit price. Costs written in the action descriptions are regular prices, so during a launch discount this answer is the price in force.",
  scope: "read",
  method: "GET",
  path: "/credits",
  input: z.object({}),
  output: z.object({
    balance: z.number(),
    movements: z.array(
      z.object({
        type: z.enum(MOVEMENT_TYPE_LIST),
        credits: z.number().describe("Negative when credits left the balance."),
        item: z.string().describe("A key of prices, a monthly plan id, payg for pay as you go, the pack id of an older purchase, adjustment, stripe_refund, stripe_dispute or stripe_dispute_won for a refunded or disputed payment, or other."),
        balanceAfter: z.number(),
        at: isoDate,
      }),
    ),
    prices: pricesOutput,
    regularPrices: regularPricesOutput,
    discount: z
      .object({ percent: z.number().describe("Percent taken off the credits of every paid read."), until: z.string().describe("Last day of the discount as YYYY-MM-DD.") })
      .nullable()
      .describe("null when no discount is running."),
    priceUnits: priceUnitsOutput,
  }),
  async run({ accountId }) {
    const [balance, movements] = await Promise.all([
      db.creditBalance.findUnique({ where: { accountId }, select: { balance: true } }),
      db.creditMovement.findMany({ where: { accountId }, orderBy: { createdAt: "desc" }, take: 20, select: { type: true, credits: true, item: true, balanceAfter: true, createdAt: true } }),
    ]);
    return {
      balance: balance?.balance ?? 0,
      movements: movements.map((m) => ({ type: movementTypeName(m.type), credits: m.credits, item: movementItemName(m.type, m.item), balanceAfter: m.balanceAfter, at: m.createdAt.toISOString() })),
      prices: priceList(quote),
      regularPrices: priceList(regularQuote),
      discount: activeDiscount(new Date()),
      priceUnits: priceUnitList(),
    };
  },
});

const listCreditMovementsAction = defineAction({
  name: "list_credit_movements",
  description: "The credit history of the account, newest first: every credit that came in or left, with what it was for, the profile when the movement belongs to one, and the balance after it. Filter by type and by month; the month is read in time_zone. Free.",
  scope: "read",
  method: "GET",
  path: "/credit-movements",
  input: z.object({
    type: z.enum(MOVEMENT_TYPE_LIST).optional().describe("Only movements of this type."),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional().describe("Only movements of this month, as YYYY-MM."),
    time_zone: z.string().min(1).max(64).optional().describe("IANA time zone the month is read in, such as America/Sao_Paulo. Defaults to UTC."),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: pageOffset,
  }),
  output: z.object({
    total: z.number().describe("Movements that match the filters."),
    balance: z.number(),
    movements: z.array(
      z.object({
        id: z.string(),
        at: isoDate,
        type: z.enum(MOVEMENT_TYPE_LIST),
        item: z.string().describe("Same names as in get_credits."),
        profile: z.object({ id: z.string(), name: z.string() }).nullable().describe("The profile the movement belongs to, when its reference names one the key can see."),
        credits: z.number().describe("Negative when credits left the balance."),
        balanceAfter: z.number(),
      }),
    ),
  }),
  async run(context, args) {
    const timeZone = args.time_zone === undefined ? "UTC" : readTimeZone(args.time_zone);
    if (!timeZone) throw new AccountApiError(400, "invalid_params", "time_zone is not a known IANA time zone, such as America/Sao_Paulo.");
    const visible = (await keyOwner(context))?.profiles ?? null;
    const page = await listCreditMovements(context.accountId, {
      type: (args.type as (typeof MOVEMENT_TYPE_LIST)[number] | undefined) ?? null,
      month: readMonth(args.month),
      timeZone,
      offset: Number(args.offset ?? 0),
      limit: Number(args.limit ?? 50),
    });
    return {
      total: page.total,
      balance: page.balance,
      movements: page.movements.map((m) => ({
        id: m.id,
        at: m.at.toISOString(),
        type: m.type,
        item: m.item,
        profile: m.profile && (!visible || visible.includes(m.profile.id)) ? m.profile : null,
        credits: m.credits,
        balanceAfter: m.balanceAfter,
      })),
    };
  },
});

const listPacks = defineAction({
  name: "list_credit_packs",
  description: "What this server sells: monthly plans, whose credits land on every paid month and add up, and the pay-as-you-go rule, one payment of any whole amount in US dollars. Prices are in US cents; the processing fee in feePercent is added on top at checkout. Credits never expire.",
  scope: "read",
  method: "GET",
  path: "/credit-packs",
  input: z.object({}),
  output: z.object({
    plans: z.array(
      z.object({
        id: z.string().describe("Pass it to create_checkout as plan_id."),
        interval: z.literal("month"),
        credits: z.number().describe("Credits added on every paid month."),
        usdCents: z.number().describe("Plan price per month, before the processing fee."),
        totalUsdCents: z.number().describe("What the person pays per month, with the processing fee."),
      }),
    ),
    payAsYouGo: z.object({
      minUsd: z.number().describe("Smallest amount_usd create_checkout accepts."),
      maxUsd: z.number().describe("Largest amount_usd create_checkout accepts."),
      rateUsdCents: z.number(),
      rateCredits: z.number().describe("credits = floor(amount_usd x 100 x rateCredits / rateUsdCents)."),
      minCredits: z.number().describe("Credits that minUsd buys."),
      minTotalUsdCents: z.number().describe("What the person pays for minUsd, with the processing fee."),
    }),
    feePercent: z.number().describe("Processing fee in percent, added to the plan price or the amount at checkout."),
  }),
  async run() {
    const percent = feePercent();
    const min = PAY_AS_YOU_GO.minUsd;
    return {
      plans: MONTHLY_PLANS.map((plan) => ({ id: plan.id, interval: "month" as const, credits: plan.credits, usdCents: plan.usdCents, totalUsdCents: checkoutTotalCents(plan.usdCents, percent) })),
      payAsYouGo: {
        minUsd: min,
        maxUsd: PAY_AS_YOU_GO.maxUsd,
        rateUsdCents: PAY_AS_YOU_GO.rate.usdCents,
        rateCredits: PAY_AS_YOU_GO.rate.credits,
        minCredits: paygCredits(min),
        minTotalUsdCents: checkoutTotalCents(min * 100, percent),
      },
      feePercent: percent,
    };
  },
});

function checkoutOffer(args: Record<string, unknown>): CheckoutOffer {
  const hasPlan = args.plan_id !== undefined;
  const hasAmount = args.amount_usd !== undefined;
  if (hasPlan === hasAmount) throw failure({ ok: false, codigo: "oferta" });
  if (hasAmount) {
    const amountUsd = readPaygAmount(Number(args.amount_usd));
    if (amountUsd === null) throw failure({ ok: false, codigo: "oferta" });
    return { kind: "payg", amountUsd };
  }
  const plan = planById(String(args.plan_id));
  if (!plan) throw failure({ ok: false, codigo: "pacote" });
  return { kind: "plan", plan };
}

const createCheckout = defineAction({
  name: "create_checkout",
  description: `Create a Stripe checkout link, with a QR code of it, for a monthly plan (plan_id) or to pay as you go (amount_usd, whole dollars from ${PAY_AS_YOU_GO.minUsd} to ${PAY_AS_YOU_GO.maxUsd}). Send exactly one of the two. Show the link or the QR to a person: they open it and pay. Credits land when Stripe confirms; call get_checkout with sessionId to know when. A plan renews every month until cancel_subscription. Nothing is charged by this call. Works before the first purchase.`,
  scope: "billing",
  method: "POST",
  path: "/checkouts",
  idempotency: "replay",
  image: (data) => (data as { qrPngDataUrl?: string }).qrPngDataUrl ?? null,
  input: z.object({
    plan_id: z.string().min(1).max(60).optional().describe("Monthly plan id from list_credit_packs."),
    amount_usd: z.number().int().min(PAY_AS_YOU_GO.minUsd).max(PAY_AS_YOU_GO.maxUsd).optional().describe(`Pay as you go: whole US dollars, ${PAY_AS_YOU_GO.minUsd} to ${PAY_AS_YOU_GO.maxUsd}.`),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    url: z.string().describe("Payment page for a person to open."),
    sessionId: z.string().describe("Pass it to get_checkout."),
    kind: z.enum(["plan", "payg"]).describe("plan starts a monthly subscription; payg is one payment."),
    planId: z.string().nullable(),
    amountUsd: z.number().describe("Plan price per month or the pay-as-you-go amount, before the fee, in US dollars."),
    credits: z.number().describe("Credits this payment adds; for a plan, every paid month."),
    totalUsdCents: z.number().describe("What the person pays: the price plus the processing fee. Every month for a plan."),
    feeUsdCents: z.number(),
    feePercent: z.number().describe("Processing fee in percent of the price."),
    expiresAt: isoDate.describe("The link stops working after this."),
    qrSvg: z.string().describe("QR code of url as an SVG document."),
    qrPngDataUrl: z.string().describe("QR code of url as a PNG data: URL. On MCP it also comes as an image content block."),
  }),
  async run(context, args) {
    await requireBillingManager(context);
    const { accountId } = context;
    const offer = checkoutOffer(args);
    const account = await db.account.findUnique({ where: { id: accountId }, select: { email: true } });
    const checkout = await createOfferCheckout({
      offer,
      accountId,
      email: account?.email ?? undefined,
      base: await publicUrl(),
      names: { fee: (percent) => `Processing fee (${percent}%)`, credits: (credits) => `Open Map SEO: ${credits.toLocaleString("en-US")} credits` },
    });
    if (!checkout.ok) throw failure({ ok: false, codigo: checkout.code === "chave" ? "sem_cobranca" : checkout.code === "assinatura" ? "assinatura" : "api" });
    const qr = await checkoutQr(checkout.url);
    return {
      url: checkout.url,
      sessionId: checkout.sessionId,
      kind: checkout.kind,
      planId: offer.kind === "plan" ? offer.plan.id : null,
      amountUsd: checkout.priceCents / 100,
      credits: checkout.credits,
      totalUsdCents: checkout.totalCents,
      feeUsdCents: checkout.feeCents,
      feePercent: checkout.feePercent,
      expiresAt: checkout.expiresAt.toISOString(),
      qrSvg: qr.svg,
      qrPngDataUrl: qr.pngDataUrl,
    };
  },
});

const subscriptionOutput = z.object({
  subscription: z
    .object({
      id: z.string(),
      planId: z.string().nullable(),
      credits: z.number().nullable().describe("Credits added on every paid month."),
      usdCents: z.number().nullable().describe("Plan price per month before the processing fee. null when the plan is no longer on sale."),
      status: z.string().describe("Stripe status: active, trialing, past_due, unpaid, incomplete, canceled or incomplete_expired."),
      cancelAtPeriodEnd: z.boolean().describe("true once cancelled: it ends at currentPeriodEnd and is not charged again."),
      currentPeriodEnd: isoDate.nullable().describe("End of the month already paid: the next renewal, or the end of a cancelled plan."),
    })
    .nullable()
    .describe("null when the account never had a monthly plan."),
});

async function subscriptionView(accountId: string) {
  const row = await currentSubscription(db, accountId);
  if (!row) return { subscription: null };
  return {
    subscription: {
      id: row.id,
      planId: row.planId,
      credits: row.credits ?? (row.planId ? (planById(row.planId)?.credits ?? null) : null),
      usdCents: row.planId ? (planById(row.planId)?.usdCents ?? null) : null,
      status: row.status,
      cancelAtPeriodEnd: row.cancelAtPeriodEnd,
      currentPeriodEnd: row.currentPeriodEnd ? row.currentPeriodEnd.toISOString() : null,
    },
  };
}

const getSubscription = defineAction({
  name: "get_subscription",
  description: "The monthly plan of the account: plan, credits per month, Stripe status, whether it was cancelled and when the paid month ends. A person can also change the card or cancel in Manage subscription, in the app.",
  scope: "billing",
  method: "GET",
  path: "/subscription",
  input: z.object({}),
  output: subscriptionOutput,
  async run({ accountId }) {
    return subscriptionView(accountId);
  },
});

const cancelSubscription = defineAction({
  name: "cancel_subscription",
  description: "Cancel the monthly plan at the end of the month already paid. Nothing else is charged, the plan keeps working until currentPeriodEnd, and credits already added stay. Calling it again changes nothing.",
  scope: "billing",
  method: "POST",
  path: "/subscription/cancel",
  destructive: true,
  input: z.object({}),
  output: subscriptionOutput,
  async run(context) {
    await requireBillingManager(context);
    const { accountId } = context;
    const result = await cancelSubscriptionAtPeriodEnd(accountId);
    if (!result.ok) throw failure({ ok: false, codigo: result.code === "chave" ? "sem_cobranca" : "sem_plano_mensal" });
    return subscriptionView(accountId);
  },
});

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
    const state = await readGridState(accountId, null, await profileIdOf(accountId, args));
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
    keyword: z.string(),
    size: z.number(),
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
    const grid = (await readGridState(accountId, String(args.id), owner.profileId)).leitura;
    if (!grid || grid.id !== args.id) throw failure({ ok: false, codigo: "nao_achou" });
    const summary = summarizeGrid(grid.pontos, grid.tamanho);
    return {
      id: grid.id,
      profileId: owner.profileId,
      keyword: grid.palavra,
      size: grid.tamanho,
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
  description: `Run a rank grid for a keyword. A grid has size x size pins, or only the pins you list in pins. The standard level costs ${priceOf("gradePonto", unitsPerPrice("gradePonto"))} for every ${unitsPerPrice("gradePonto")} pins, rounded up once per grid (7 x 7 costs ${regularPrice("gradePonto", 49)}); premium costs ${priceOf("gradePontoPremium")} per pin and ultra ${regularPrice("gradePontoUltra")}. ${PRICE_NOTE} Standard is queued and takes from 20 seconds to a few minutes; premium and ultra answer in seconds. Returns the grid id; read it with get_grid.`,
  scope: "run",
  method: "POST",
  path: "/grids",
  idempotency: "native",
  input: z.object({
    keyword: z.string().min(1).max(80),
    size: z.coerce.number().int().min(3).max(15).default(7).describe("Pins per side, 3 to 15."),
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
    const result = typeof args.profile_id === "string" ? await runProfileGrid(accountId, args.profile_id, { ...request, trackingId: null }) : await runAccountGrid(accountId, request);
    const done = unwrap(result);
    return { id: done.id, creditsCharged: done.charged, repeated: done.repetida };
  },
});

export const healthData = z
  .object({
    placeId: z.string(),
    name: z.string(),
    claimed: z.boolean().nullable(),
    primaryCategory: z.string().nullable(),
    additionalCategories: z.array(z.string()),
    description: z.string().nullable(),
    phone: z.string().nullable(),
    site: z.string().nullable(),
    daysWithHours: z.number().describe("Days of the week with opening hours, 0 to 7."),
    fullAddress: z.boolean(),
    photoCount: z.number(),
    hasCover: z.boolean(),
    googleRating: z.number().nullable(),
    reviewCount: z.number(),
    attributes: z.array(z.string()),
    services: z.array(z.string()),
  })
  .describe("Public profile data read from Google at that time.");

const getHealth = defineAction({
  name: "get_health",
  description: "Health readings of a profile: score from 0 to 100 and the profile data read each time. The last 12 readings, oldest first.",
  scope: "read",
  method: "GET",
  path: "/health",
  input: z.object({ profile_id: profileId }),
  output: z.object({ profile: profileRef, readings: z.array(z.object({ readAt: isoDate, score: z.number().describe("0 to 100."), data: healthData.nullable() })) }),
  async run({ accountId }, args) {
    const state = await readHealthState(accountId, await profileIdOf(accountId, args));
    return {
      profile: state.profile ? { id: state.profile.id, name: state.profile.name } : null,
      readings: state.readings.slice(-12).map((r) => ({ readAt: r.readAt.toISOString(), score: r.nota, data: r.profile })),
    };
  },
});

const runHealth = defineAction({
  name: "run_health",
  description: `Read the profile's health now. Costs ${priceOf("saude")}. ${PRICE_NOTE} Returns the score; read the detail with get_health.`,
  scope: "run",
  method: "POST",
  path: "/health",
  idempotency: "native",
  input: z.object({ profile_id: profileId, idempotency_key: idempotencyKey }),
  output: z.object({ score: z.number().describe("0 to 100."), ...charge }),
  async run({ accountId }, args) {
    const key = keyOf(args);
    const done = unwrap(typeof args.profile_id === "string" ? await readProfileById(accountId, args.profile_id, key) : await readAccountProfile(accountId, key));
    return { score: done.nota, creditsCharged: done.charged, repeated: done.repetida };
  },
});

const competitorsRead = {
  term: z.string().describe("The category searched."),
  city: z.string(),
  searched: z.number().describe("Businesses the search returned."),
  you: z.object({ name: z.string(), rank: z.number().nullable().describe("null when the profile was not in the results."), rating: z.number().nullable(), reviewCount: z.number().nullable(), hasSite: z.boolean(), latitude: z.number().nullable(), longitude: z.number().nullable() }),
  competitors: z.array(
    z.object({
      placeId: z.string().describe("Pass it to run_keyword_gap as competitor_place_id."),
      name: z.string(),
      address: z.string().nullable(),
      category: z.string().nullable(),
      rating: z.number().nullable(),
      reviewCount: z.number().nullable(),
      site: z.string().nullable(),
      phone: z.string().nullable(),
      mapsLink: z.string().nullable(),
      latitude: z.number().nullable(),
      longitude: z.number().nullable(),
      rank: z.number(),
    }),
  ),
};

function competitorsView(reading: CompetitorsReading) {
  return {
    term: reading.term,
    city: reading.city,
    searched: reading.searched,
    you: { name: reading.you.name, rank: reading.you.rank, rating: reading.you.rating, reviewCount: reading.you.reviewCount, hasSite: reading.you.hasSite, latitude: reading.you.latitude, longitude: reading.you.longitude },
    competitors: reading.competitors.map((c) => ({ placeId: c.placeId, name: c.name, address: c.address, category: c.category, rating: c.rating, reviewCount: c.reviewCount, site: c.site, phone: c.phone, mapsLink: c.mapsLink, latitude: c.latitude, longitude: c.longitude, rank: c.rank })),
  };
}

const getCompetitors = defineAction({
  name: "get_competitors",
  description: "The latest competitor read of a profile: where it ranks for its category in its city and the top businesses around it.",
  scope: "read",
  method: "GET",
  path: "/competitors",
  input: z.object({ profile_id: profileId }),
  output: z.object({ credits: z.number().describe("What run_competitors costs."), latest: z.object({ readAt: isoDate, ...competitorsRead }).nullable() }),
  async run({ accountId }, args) {
    const state = await readCompetitorsState(accountId, await profileIdOf(accountId, args));
    return { credits: state.preco, latest: state.ultima ? { readAt: state.ultima.lidaEm.toISOString(), ...competitorsView(state.ultima.leitura) } : null };
  },
});

const runCompetitors = defineAction({
  name: "run_competitors",
  description: `Search a profile's competitors now. Costs ${priceOf("concorrentes")}. ${PRICE_NOTE}`,
  scope: "run",
  method: "POST",
  path: "/competitors",
  idempotency: "native",
  input: z.object({ profile_id: profileId, idempotency_key: idempotencyKey }),
  output: z.object({ ...charge, ...competitorsRead }),
  async run({ accountId }, args) {
    const done = unwrap(await searchAccountCompetitors(accountId, keyOf(args), await profileIdOf(accountId, args)));
    return { creditsCharged: done.charged, repeated: done.repetida, ...competitorsView(done.leitura) };
  },
});

const PHONE_MATCH = { confere: "match", diferente: "different", ausente: "missing" } as const;
const ADDRESS_MATCH = { confere: "match", ausente: "missing" } as const;
const CITATION_SOURCE = { pagina: "page", trecho: "snippet" } as const;
const CITATION_STATE = { consistente: "consistent", divergente: "mismatched", incompleta: "incomplete" } as const;

const nap = z.object({ name: z.string(), address: z.string().nullable(), phone: z.string().nullable(), city: z.string().nullable() }).describe("Name, address and phone the directories are compared with.");

const citationCheck = z.object({
  readAt: isoDate,
  country: z.string(),
  nap,
  citations: z.array(
    z.object({
      directory: z.string().describe("Directory id."),
      directoryName: z.string(),
      url: z.string(),
      title: z.string(),
      nameMatches: z.boolean(),
      phone: z.enum(["match", "different", "missing"]),
      address: z.enum(["match", "missing"]),
      source: z.enum(["page", "snippet"]).describe("Whether the listing page or only the search snippet was read."),
      state: z.enum(["consistent", "mismatched", "incomplete"]),
    }),
  ),
  missing: z.array(z.object({ directory: z.string(), name: z.string(), signupUrl: z.string() })).describe("Directories where the business was not found."),
  totalDirectories: z.number(),
  consistency: z.number().nullable().describe("Share of citations that match, 0 to 100."),
});

function citationView(readAt: Date, result: CheckOutcome) {
  return {
    readAt: readAt.toISOString(),
    country: result.country,
    nap: { name: result.nap.name, address: result.nap.address, phone: result.nap.phone, city: result.nap.city },
    citations: result.citations.map((c) => ({ directory: c.directory, directoryName: c.directoryName, url: c.url, title: c.title, nameMatches: c.name, phone: PHONE_MATCH[c.phone], address: ADDRESS_MATCH[c.address], source: CITATION_SOURCE[c.source], state: CITATION_STATE[c.state] })),
    missing: result.missing.map((m) => ({ directory: m.directory, name: m.name, signupUrl: m.signupUrl })),
    totalDirectories: result.totalDirectories,
    consistency: result.consistency,
  };
}

const getCitations = defineAction({
  name: "get_citations",
  description: "Citation checks of a profile: directories where the business is listed, whether name, address and phone match, and directories where it is missing. The last 5 checks, newest first.",
  scope: "read",
  method: "GET",
  path: "/citations",
  input: z.object({ profile_id: profileId }),
  output: z.object({ profile: profileRef, nap: nap.nullable(), checks: z.array(citationCheck) }),
  async run({ accountId }, args) {
    const state = await readCitationsState(accountId, await profileIdOf(accountId, args));
    return {
      profile: state.perfil ? { id: state.perfil.id, name: state.perfil.nome } : null,
      nap: state.nap ? { name: state.nap.name, address: state.nap.address, phone: state.nap.phone, city: state.nap.city } : null,
      checks: state.checks.slice(0, 5).map((check) => citationView(check.feitaEm, check.result)),
    };
  },
});

const runCitations = defineAction({
  name: "run_citations",
  description: `Check a profile's citations now. Costs ${priceOf("citacoes")}. ${PRICE_NOTE} Read the result with get_citations.`,
  scope: "run",
  method: "POST",
  path: "/citations",
  idempotency: "native",
  input: z.object({ profile_id: profileId, idempotency_key: idempotencyKey }),
  output: z.object({ found: z.number().describe("Directories where the business is listed."), mismatched: z.number().describe("Listings whose phone or address differs."), ...charge }),
  async run({ accountId }, args) {
    const done = unwrap(await verifyAccountCitations(accountId, keyOf(args), await profileIdOf(accountId, args)));
    return { found: done.achadas, mismatched: done.divergentes, creditsCharged: done.charged, repeated: done.repetida };
  },
});

const leadBusiness = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  address: z.string(),
  phone: z.string(),
  site: z.string(),
  rating: z.number().nullable(),
  reviewCount: z.number(),
  claimed: z.boolean().nullable(),
  placeId: z.string().nullable(),
  mapsLink: z.string(),
});

const listLeadSearches = defineAction({
  name: "list_lead_searches",
  description: "The latest lead searches of the account, including Google Maps lists sent from the Chrome extension.",
  scope: "read",
  method: "GET",
  path: "/lead-searches",
  input: z.object({}),
  output: z.object({
    searches: z.array(
      z.object({
        id: z.string(),
        term: z.string(),
        city: z.string(),
        country: z.string().nullable(),
        found: z.number().describe("Businesses Google Maps had."),
        returned: z.number().describe("Businesses stored in the search."),
        credits: z.number(),
        source: z.enum(["search", "extension"]).describe("search: a paid lead search. extension: a Google Maps result list sent free from the Chrome extension."),
        createdAt: isoDate,
      }),
    ),
  }),
  async run({ accountId }) {
    const searches = await listSearches(accountId);
    return { searches: searches.map((s) => ({ id: s.id, term: s.term, city: s.city, country: s.country, found: s.found, returned: s.refunded, credits: s.cost, source: s.source, createdAt: s.createdAt })) };
  },
});

const getLeadSearch = defineAction({
  name: "get_lead_search",
  description: "The businesses found by one lead search.",
  scope: "read",
  method: "GET",
  path: "/lead-searches/{id}",
  input: z.object({ id: z.string().min(1).max(64).describe("Search id from list_lead_searches or run_lead_search.") }),
  output: z.object({ items: z.array(leadBusiness) }),
  async run({ accountId }, args) {
    const items = await readSearch(accountId, String(args.id));
    if (!items) throw failure({ ok: false, codigo: "nao_achou" });
    return { items };
  },
});

const runLeadSearch = defineAction({
  name: "run_lead_search",
  description: `Search businesses by term and city on Google Maps. Costs ${priceOf("leads")}; part comes back when few are found. ${PRICE_NOTE} A repeated idempotency_key returns the stored search at no cost.`,
  scope: "run",
  method: "POST",
  path: "/lead-searches",
  idempotency: "native",
  input: z.object({
    term: z.string().min(1).max(80).describe("What the business is, for example dentist."),
    city: z.string().min(1).max(60),
    country: z.string().regex(/^[A-Za-z]{2}$/).describe("Two-letter country code, for example BR."),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    searchId: z.string().nullable().describe("Id for get_lead_search. null when nothing was found."),
    found: z.number(),
    truncated: z.boolean().describe("true when Google Maps had more businesses than limit."),
    balance: z.number().nullable(),
    items: z.array(leadBusiness),
    ...charge,
  }),
  async run({ accountId }, args) {
    const result = await executeSearch(accountId, { term: args.term, city: args.city, country: String(args.country).toUpperCase(), limite: Number(args.limit), chave: leadSearchKey(args) });
    if (!result.ok) throw failure({ ok: false, codigo: result.erro, saldo: result.saldo });
    return { searchId: result.searchId, found: result.found, truncated: result.truncated, balance: result.saldo, items: result.items, creditsCharged: result.custo, repeated: result.repetido };
  },
});

export const RUN_ACTIONS: AccountAction[] = [
  getCredits,
  listCreditMovementsAction,
  listPacks,
  createCheckout,
  getSubscription,
  cancelSubscription,
  listGrids,
  getGrid,
  getGridLink,
  createGridLinkAction,
  revokeGridLinkAction,
  runGridAction,
  getHealth,
  runHealth,
  getCompetitors,
  runCompetitors,
  getCitations,
  runCitations,
  listLeadSearches,
  getLeadSearch,
  runLeadSearch,
];

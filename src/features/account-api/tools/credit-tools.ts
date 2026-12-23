import "server-only";

import { z } from "zod";

import { checkoutQr } from "@/features/billing/stripe/checkout-qr";
import { MONTHLY_PLANS, PAY_AS_YOU_GO, paygCredits, planById, readPaygAmount } from "@/features/billing/offer";
import { checkoutTotalCents, feePercent } from "@/features/billing/stripe/fee";
import { cancelSubscriptionAtPeriodEnd, createOfferCheckout, type CheckoutOffer } from "@/features/billing/stripe/offer-checkout";
import { currentSubscription } from "@/features/billing/stripe/subscription-store";
import { activeDiscount } from "@/features/billing/discount";
import { isBillingOn } from "@/features/billing/mode";
import { quote, regularPrice, type PriceItem } from "@/features/gbp/prices";
import { publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";

import { readMonth, readTimeZone } from "@/features/credit-history/model";
import { listCreditMovements } from "@/features/credit-history/store";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { keyOwner, requireAccountManager } from "@/features/account-api/owner";
import { AccountApiError, failure } from "@/features/account-api/failures";
import { MOVEMENT_TYPE_LIST, movementItemName, movementTypeName, PRICE_NAME_LIST, priceList, priceUnitList } from "@/features/account-api/price-names";
import { idempotencyKey, isoDate, pageOffset } from "@/features/account-api/shared";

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
    await requireAccountManager(context);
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
    await requireAccountManager(context);
    const { accountId } = context;
    const result = await cancelSubscriptionAtPeriodEnd(accountId);
    if (!result.ok) throw failure({ ok: false, codigo: result.code === "chave" ? "sem_cobranca" : "sem_plano_mensal" });
    return subscriptionView(accountId);
  },
});

export const CREDIT_ACTIONS: AccountAction[] = [getCredits, listCreditMovementsAction, listPacks, createCheckout, getSubscription, cancelSubscription];

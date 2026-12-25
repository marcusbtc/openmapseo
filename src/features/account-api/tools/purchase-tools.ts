import "server-only";

import { z } from "zod";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { AccountApiError, failure } from "@/features/account-api/failures";
import { fail, idempotencyKey, isoDate } from "@/features/account-api/shared";
import { MONTHLY_PLANS, PAY_AS_YOU_GO, paygCredits, planById, readPaygAmount } from "@/features/billing/offer";
import { PURCHASE_PATH, purchaseView, readSessionId } from "@/features/billing/purchase";
import { checkoutQr } from "@/features/billing/stripe/checkout-qr";
import { checkoutTotalCents, feePercent } from "@/features/billing/stripe/fee";
import { cancelSubscriptionAtPeriodEnd, createOfferCheckout, createPortalSession, type CheckoutOffer } from "@/features/billing/stripe/offer-checkout";
import { readPackCheckout } from "@/features/billing/stripe/pack-checkout";
import { creditedForSession, currentSubscription } from "@/features/billing/stripe/subscription-store";
import { readBalance } from "@/features/gbp/balance";
import { publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";

const REFUSALS = {
  plan: [404, "unknown_pack", "Unknown plan. list_credit_packs has the plan ids."],
  offer: [400, "invalid_params", "Send plan_id for a monthly plan or amount_usd to pay as you go, not both."],
  subscribed: [409, "already_subscribed", "This account already has a monthly plan; get_subscription has it. A new plan can start once it ends, and pay as you go (amount_usd) works at any time."],
  noPlan: [404, "no_subscription", "This account has no monthly plan to cancel."],
  noCustomer: [404, "no_customer", "This account has not paid through Stripe yet, so there is nothing to manage. create_checkout starts a payment."],
  closed: [503, "billing_off", "This server does not sell credits."],
} as const;

function refusal(reason: keyof typeof REFUSALS): AccountApiError {
  const [status, code, message] = REFUSALS[reason];
  return new AccountApiError(status, code, message);
}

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
  if (hasPlan === hasAmount) throw refusal("offer");
  if (hasAmount) {
    const amountUsd = readPaygAmount(Number(args.amount_usd));
    if (amountUsd === null) throw refusal("offer");
    return { kind: "payg", amountUsd };
  }
  const plan = planById(String(args.plan_id));
  if (!plan) throw refusal("plan");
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
  async run({ accountId }, args) {
    const offer = checkoutOffer(args);
    const account = await db.account.findUnique({ where: { id: accountId }, select: { email: true } });
    const checkout = await createOfferCheckout({
      offer,
      accountId,
      email: account?.email ?? undefined,
      base: await publicUrl(),
      names: { fee: (percent) => `Processing fee (${percent}%)`, credits: (credits) => `Open Map SEO: ${credits.toLocaleString("en-US")} credits` },
    });
    if (!checkout.ok) throw checkout.code === "chave" ? refusal("closed") : checkout.code === "assinatura" ? refusal("subscribed") : failure({ ok: false, codigo: "api" });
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
  async run({ accountId }) {
    const result = await cancelSubscriptionAtPeriodEnd(accountId);
    if (!result.ok) throw refusal(result.code === "chave" ? "closed" : "noPlan");
    return subscriptionView(accountId);
  },
});

type CheckoutStatus = { status: "open" | "paid" | "expired"; creditsAdded: number; creditsLanded: boolean; expiresAt: string | null };

async function checkoutStatus(accountId: string, sessionId: string): Promise<CheckoutStatus> {
  const credited = await creditedForSession(db, sessionId);
  if (credited && credited.accountId !== accountId) return fail("nao_achou");
  const view = purchaseView({ sessionId, accountId, credited, balance: 0, startedAt: null, now: Date.now() });
  if (view.state === "done") return { status: "paid", creditsAdded: view.credits, creditsLanded: true, expiresAt: null };
  const remote = await readPackCheckout(sessionId);
  if (!remote.ok) throw remote.code === "chave" ? refusal("closed") : failure({ ok: false, codigo: "nao_achou" });
  if (remote.accountId !== accountId) return fail("nao_achou");
  const status = remote.paid ? "paid" : remote.status === "expired" ? "expired" : "open";
  return { status, creditsAdded: 0, creditsLanded: false, expiresAt: remote.expiresAt.toISOString() };
}

const WAIT_STEP_MS = 2000;

const getCheckout = defineAction({
  name: "get_checkout",
  description: "Status of a checkout from create_checkout: open (not paid yet), paid or expired, the credits it added (for a monthly plan, the first month) and the balance now. Send wait_seconds to wait up to 30 seconds for the payment before answering, instead of polling. Works before the first purchase.",
  scope: "read",
  method: "GET",
  path: "/checkouts/{id}",
  input: z.object({
    id: z.string().regex(/^cs_(test|live)_[A-Za-z0-9]{10,200}$/).describe("sessionId from create_checkout."),
    wait_seconds: z.coerce.number().int().min(0).max(30).default(0).describe("Wait this long for the payment to land while the checkout is open."),
  }),
  output: z.object({
    id: z.string(),
    status: z.enum(["open", "paid", "expired"]),
    creditsAdded: z.number().describe("Credits this checkout added. 0 until they land."),
    creditsLanded: z.boolean().describe("true once the credits are in the balance. A paid checkout lands within seconds."),
    balance: z.number(),
    expiresAt: isoDate.nullable().describe("When an open checkout stops working. null once the credits landed."),
  }),
  async run({ accountId }, args) {
    const sessionId = readSessionId(String(args.id));
    if (!sessionId) return fail("invalido");
    const deadline = Date.now() + Number(args.wait_seconds) * 1000;
    let state = await checkoutStatus(accountId, sessionId);
    while ((state.status === "open" || (state.status === "paid" && !state.creditsLanded)) && Date.now() + WAIT_STEP_MS <= deadline) {
      await new Promise((resolve) => setTimeout(resolve, WAIT_STEP_MS));
      state = await checkoutStatus(accountId, sessionId);
    }
    return { id: sessionId, ...state, balance: await readBalance(accountId) };
  },
});

const getBillingPortalLink = defineAction({
  name: "get_billing_portal_link",
  description: "A Stripe link where a person changes the card, sees invoices or cancels the monthly plan, the same page as Manage subscription in the app. Show it to the person; it works for a short time. Free. Owner or manager key only.",
  scope: "billing",
  method: "POST",
  path: "/subscription/portal",
  input: z.object({}),
  output: z.object({ url: z.string().describe("Stripe page for the person to open.") }),
  async run(context) {
    const portal = await createPortalSession(context.accountId, `${await publicUrl()}${PURCHASE_PATH}`);
    if (!portal.ok) throw portal.code === "chave" ? refusal("closed") : refusal("noCustomer");
    return { url: portal.url };
  },
});

export const PURCHASE_ACTIONS: readonly AccountAction[] = [listPacks, createCheckout, getSubscription, cancelSubscription];

export const CHECKOUT_ACTIONS: readonly AccountAction[] = [getCheckout];

export const PORTAL_ACTIONS: readonly AccountAction[] = [getBillingPortalLink];

import { after } from "next/server";
import Stripe from "stripe";

import { sendPurchaseAlert } from "@/features/billing/purchase-alert";
import { sendPurchaseReceipt } from "@/features/billing/receipt-delivery";
import { cancelPlan } from "@/features/billing/stripe/cancel-plans";
import { planCanceller } from "@/features/billing/stripe/cancel-plans-stripe";
import { receiveWebhook } from "@/features/billing/stripe/credit";
import { feePercent } from "@/features/billing/stripe/fee";
import { stripeKeyFromEnv } from "@/features/billing/stripe/key";
import { handleStripeEvent } from "@/features/billing/stripe/offer-events";
import { purchaseIdsOfPayment, readCharge, readPaidInvoice, readSubscriptionState, stripeFromEnv } from "@/features/billing/stripe/offer-stripe";
import { prismaReversalStore } from "@/features/billing/stripe/reversal-store";
import { accountExists, prismaCreditStore } from "@/features/billing/stripe/store";
import { prismaSubscriptionStore } from "@/features/billing/stripe/subscription-store";
import { db } from "@/platform/db/db";

export const dynamic = "force-dynamic";

function client(): Stripe {
  const stripe = stripeFromEnv();
  if (!stripe) throw new Error("missing Stripe key");
  return stripe;
}

export async function POST(request: Request) {
  const body = await request.text();
  const signature = request.headers.get("stripe-signature");
  const className = stripeKeyFromEnv();
  const result = await receiveWebhook({
    live: className.tipo === "pronta" ? className.modo === "live" : null,
    corpo: body,
    assinatura: signature,
    segredo: process.env.STRIPE_WEBHOOK_SECRET,
    verificar(payload, header, secret) {
      return Stripe.webhooks.constructEvent(payload, header, secret);
    },
    creditar: (event) =>
      handleStripeEvent(
        {
          store: prismaCreditStore(db),
          subscriptions: prismaSubscriptionStore(db),
          session: (sessionId) => client().checkout.sessions.retrieve(sessionId, { expand: ["line_items.data.price.product"] }),
          invoice: (invoiceId) => readPaidInvoice(client(), invoiceId),
          subscription: (subscriptionId) => readSubscriptionState(client(), subscriptionId),
          cancelPlan: (subscriptionId) => cancelPlan(planCanceller(client()), subscriptionId),
          percent: feePercent(),
          onCredited: (purchase) => {
            after(() => sendPurchaseReceipt(purchase));
            after(() => sendPurchaseAlert(purchase));
          },
          reversals: {
            store: prismaReversalStore(db),
            charge: (chargeId) => readCharge(client(), chargeId),
            purchaseIds: (paymentIntentId) => purchaseIdsOfPayment(client(), paymentIntentId, (accountId) => accountExists(db, accountId)),
          },
        },
        event,
      ),
  });
  return Response.json(result.corpo, { status: result.status });
}

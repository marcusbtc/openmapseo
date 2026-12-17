import Stripe from "stripe";

import { MONTHLY_PLANS } from "../src/features/billing/offer";
import { classifyStripeKey, stripeMode } from "../src/features/billing/stripe/key";
import { runSync, stripeClient, type PricesClient, type StripeCatalogo } from "../src/features/billing/stripe/catalog";
import { stripePlansClient, syncPlans, type StripePlans } from "../src/features/billing/stripe/plan-catalog";

const value = process.env.STRIPE_SECRET_KEY;
const key = classifyStripeKey(value, stripeMode());

function noCall(): never {
  throw new Error("no Stripe call without a ready key");
}

const offline: PricesClient = {
  searchByLookup: async () => noCall(),
  createProduct: async () => noCall(),
  updateMetadata: async () => noCall(),
  createPrice: async () => noCall(),
  archivePrice: async () => noCall(),
};

const stripe = key.tipo === "pronta" ? new Stripe(key.chave) : null;
const client = stripe ? stripeClient(stripe as unknown as StripeCatalogo) : offline;

const result = await runSync(value, client);
console.log(result.linha);
if (result.codigo === 0 && stripe) {
  const plans = await syncPlans(stripePlansClient(stripe as unknown as StripePlans), MONTHLY_PLANS);
  console.log(`Monthly plans (${MONTHLY_PLANS.map((plan) => plan.id).join(", ")}): created ${plans.created}, replaced ${plans.replaced}, already there ${plans.existing}.`);
}
process.exit(result.codigo);

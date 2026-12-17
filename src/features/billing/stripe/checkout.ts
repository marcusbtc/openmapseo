import type { ApprovedPack } from "@/features/gbp/prices";

export type SessionRequest = {
  mode: "payment";
  client_reference_id: string;
  success_url: string;
  cancel_url: string;
  metadata: { accountId: string; lookupKey: string; locale?: string };
  customer_email?: string;
  locale?: CheckoutLocale;
  adaptive_pricing: { enabled: false };
  line_items: Array<{ price: string; quantity: 1 } | { price_data: { currency: "usd"; unit_amount: number; product_data: { name: string } }; quantity: 1 }>;
  integration_identifier: string;
};

const CHECKOUT_LOCALES = ["en", "pt-BR", "es"] as const;
type CheckoutLocale = (typeof CHECKOUT_LOCALES)[number];

export function checkoutLocale(locale: string | undefined): CheckoutLocale | undefined {
  return CHECKOUT_LOCALES.find((known) => known === locale);
}

export function lookupPrice(
  list: ReadonlyArray<{ id: string; lookup_key: string | null; active: boolean; unit_amount: number | null }>,
  lookup: string,
  cents: number,
): string | null {
  const finding = list.find((p) => p.active && p.lookup_key === lookup && p.unit_amount === cents);
  return finding?.id ?? null;
}

export function checkoutSessionRequest(input: {
  pacote: ApprovedPack;
  priceId: string;
  accountId: string;
  successUrl: string;
  cancelUrl: string;
  sufixo: string;
  fee?: { cents: number; name: string };
  locale?: string;
  email?: string;
}): SessionRequest {
  const language = checkoutLocale(input.locale);
  if (!/^[a-z]{8}$/.test(input.sufixo)) throw new TypeError("sufixo");
  return {
    mode: "payment",
    client_reference_id: input.accountId,
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    metadata: { accountId: input.accountId, lookupKey: input.pacote.id, ...(input.locale ? { locale: input.locale } : {}) },
    ...(input.email ? { customer_email: input.email } : {}),
    ...(language ? { locale: language } : {}),
    adaptive_pricing: { enabled: false },
    line_items: [
      { price: input.priceId, quantity: 1 },
      ...(input.fee && input.fee.cents > 0
        ? [{ price_data: { currency: "usd" as const, unit_amount: input.fee.cents, product_data: { name: input.fee.name } }, quantity: 1 as const }]
        : []),
    ],
    integration_identifier: `opengbp_precos_${input.sufixo}`,
  };
}

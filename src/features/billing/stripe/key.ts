
export type StripeMode = "teste" | "live";

export type StripeKey =
  | { tipo: "ausente" }
  | { tipo: "pronta"; modo: StripeMode; chave: string }
  | { tipo: "recusada"; motivo: "live" | "teste" | "formato" };

export function stripeMode(value: string | undefined = process.env.STRIPE_MODE): StripeMode {
  return value?.trim().toLowerCase() === "live" ? "live" : "teste";
}

const PREFIXES: Record<StripeMode, readonly string[]> = { teste: ["sk_test_", "rk_test_"], live: ["sk_live_", "rk_live_"] };

export function classifyStripeKey(value: string | undefined, mode: StripeMode = stripeMode()): StripeKey {
  const key = value?.trim() ?? "";
  if (!key) return { tipo: "ausente" };
  const other: StripeMode = mode === "live" ? "teste" : "live";
  if (PREFIXES[other].some((prefix) => key.startsWith(prefix))) return { tipo: "recusada", motivo: other };
  if (PREFIXES[mode].some((prefix) => key.startsWith(prefix) && key.length > prefix.length)) return { tipo: "pronta", modo: mode, chave: key };
  return { tipo: "recusada", motivo: "formato" };
}

export const stripeKeyFromEnv = (): StripeKey => classifyStripeKey(process.env.STRIPE_SECRET_KEY, stripeMode());

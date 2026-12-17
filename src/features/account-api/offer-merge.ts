import type { Input } from "@/features/offers/model";

type Sent = { name?: unknown; description?: unknown; price?: unknown };

const pick = (value: unknown, fallback: string) => (typeof value === "string" ? value : fallback);

export function mergeOffer(current: Input | null, sent: Sent): Input | null {
  if (!current) return typeof sent.name === "string" ? { name: sent.name, description: pick(sent.description, ""), price: pick(sent.price, "") } : null;
  if (sent.name === undefined && sent.description === undefined && sent.price === undefined) return null;
  return { name: pick(sent.name, current.name), description: pick(sent.description, current.description), price: pick(sent.price, current.price) };
}

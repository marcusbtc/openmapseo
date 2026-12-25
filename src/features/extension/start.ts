import { z } from "zod";

import { spendsCredits } from "@/features/gbp/balance";
import { depthPrices } from "@/features/pre-analysis/price";
import { placeOfAddress } from "@/features/pre-analysis/types";

import { issueTicket } from "./ticket";

const ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/;

const BODY = z.strictObject({
  place: z.string().refine((value) => placeOfAddress(value) !== null),
  depth: z.enum(["quick", "full"]),
  credits: z.number().nullable(),
});

export type ButtonPrices = { quick: number | null; full: number | null };

export function buttonPrices(): ButtonPrices {
  if (!spendsCredits("data")) return { quick: null, full: null };
  const prices = depthPrices();
  return { quick: prices.rapida, full: prices.completa };
}

export function fromExtension(origin: string | null): boolean {
  return ORIGIN.test(origin ?? "");
}

export async function startFromExtension(accountId: string, raw: unknown, now: number) {
  const body = BODY.safeParse(raw);
  if (!body.success) return { ok: false as const, code: "body" as const };
  const { place, depth, credits } = body.data;
  if (credits !== buttonPrices()[depth]) return { ok: false as const, code: "price" as const };
  const start = await issueTicket({ accountId, place, depth }, now);
  return { ok: true as const, openUrl: `/app/pre-analysis?${new URLSearchParams({ placeId: place, depth, start })}` };
}

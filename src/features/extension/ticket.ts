import { randomUUID } from "node:crypto";

import { safeEqual, signValue } from "@/platform/crypto/crypto";

const LIFE_MS = 2 * 60_000;

export type Start = { accountId: string; place: string; depth: "quick" | "full" };

function signature(start: Start, expires: string, key: string): Promise<string> {
  return signValue(JSON.stringify(["extension-start", start.accountId, start.place, start.depth, expires, key]));
}

export async function issueTicket(start: Start, now: number): Promise<string> {
  const expires = String(now + LIFE_MS);
  const key = randomUUID();
  return `${expires}.${key}.${await signature(start, expires, key)}`;
}

export async function ticketKey(accountId: string, address: Record<string, unknown>, now = Date.now()): Promise<string | null> {
  const { placeId: place, depth, start: ticket } = address;
  if (typeof ticket !== "string" || typeof place !== "string" || (depth !== "quick" && depth !== "full")) return null;
  const [expires, key, signed, ...rest] = ticket.split(".");
  if (!expires || !key || !signed || rest.length > 0 || !/^\d{13}$/.test(expires) || Number(expires) < now) return null;
  return safeEqual(signed, await signature({ accountId, place, depth }, expires, key)) ? key : null;
}

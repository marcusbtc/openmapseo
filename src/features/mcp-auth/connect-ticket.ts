import "server-only";

import { safeEqual, signValue } from "@/platform/crypto/crypto";

const TICKET_SECONDS = 60 * 60;

const signed = (accountId: string, expires: string) => signValue(`google-connect.${accountId}.${expires}`);

export async function connectTicket(accountId: string, now = Date.now()): Promise<{ ticket: string; expiresAt: Date }> {
  const expires = String(Math.floor(now / 1000) + TICKET_SECONDS);
  return { ticket: `${accountId}.${expires}.${await signed(accountId, expires)}`, expiresAt: new Date(Number(expires) * 1000) };
}

export async function readConnectTicket(ticket: string | null | undefined, now = Date.now()): Promise<string | null> {
  const [accountId, expires, signature, extra] = (ticket ?? "").split(".");
  if (!accountId || !expires || !signature || extra !== undefined || !/^\d+$/.test(expires)) return null;
  if (Number(expires) * 1000 < now) return null;
  return safeEqual(signature, await signed(accountId, expires)) ? accountId : null;
}

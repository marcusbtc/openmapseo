import { APPROVED_PACKS, type ApprovedPack } from "@/features/gbp/prices";

import { reportByHand } from "./by-hand";
import { feeCents } from "./fee";

const PAID_KINDS = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);

export type CreditResult =
  | { tipo: "ignorado" }
  | { tipo: "pending" }
  | { tipo: "recusado"; motivo: "pacote" | "valor" | "conta" | "metadata" }
  | { tipo: "ja_creditado"; saldo: number }
  | { tipo: "creditado"; saldo: number; creditos: number }
  | { tipo: "reversed"; saldo: number; creditos: number; repeated: boolean };

export type CreditStore = {
  credit(input: {
    accountId: string;
    eventId: string;
    sessionId: string;
    packId: string;
    credits: number;
    reference: string;
  }): Promise<{ kind: "creditado"; balance: number } | { kind: "ja_creditado"; balance: number }>;
  accountExists?(accountId: string): Promise<boolean>;
};

export type CreditedPurchase = {
  accountId: string;
  eventId: string;
  sessionId: string;
  packId: string;
  credits: number;
  cents: number;
  balance: number;
  locale: string;
  customerEmail: string;
};

export type CreditedHook = (purchase: CreditedPurchase) => void | Promise<void>;

type Meta = Record<string, string>;

type ParsedSession = {
  sessionId: string;
  paymentStatus: string;
  accountId: string;
  cents: number;
  lookupKey: string | null;
  priceMeta: Meta;
  productMeta: Meta;
  locale: string;
  customerEmail: string;
};

type Reading =
  | { tipo: "ignorar" }
  | { tipo: "incompleta"; eventId: string; sessionId: string; nome: string }
  | { tipo: "pronto"; eventId: string; nome: string; sessao: ParsedSession };

function object(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function metaDe(value: unknown): Meta {
  const box = object(value);
  const raw = box ? object(box.metadata) : null;
  if (!raw) return {};
  const output: Meta = {};
  for (const [key, item] of Object.entries(raw)) {
    if (typeof item === "string") output[key] = item;
  }
  return output;
}

export function metadataCredits(price: Meta, product: Meta): number | null {
  const raw = price.credits || product.credits;
  if (!raw || !/^[0-9]+$/.test(raw)) return null;
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || String(n) !== raw) return null;
  return n;
}

function sessionOf(raw: Record<string, unknown>): { incompleta: true; sessionId: string } | { incompleta: false; sessao: ParsedSession } | null {
  const sessionId = text(raw.id);
  if (!sessionId) return null;
  const items = object(raw.line_items);
  const data = items && Array.isArray(items.data) ? items.data : null;
  if (!data || data.length === 0) return { incompleta: true, sessionId };
  const row = object(data[0]);
  const price = row ? object(row.price) : null;
  if (!price) return { incompleta: true, sessionId };
  const product = object(price.product);
  const sessionMeta = metaDe(raw);
  const accountId = sessionMeta.accountId || text(raw.client_reference_id);
  const cents = typeof raw.amount_total === "number" ? raw.amount_total : Number.NaN;
  return {
    incompleta: false,
    sessao: {
      sessionId,
      paymentStatus: text(raw.payment_status),
      accountId,
      cents,
      lookupKey: text(price.lookup_key) || null,
      priceMeta: metaDe(price),
      productMeta: product ? metaDe(product) : {},
      locale: sessionMeta.locale || text(raw.locale),
      customerEmail: text(object(raw.customer_details)?.email) || text(raw.customer_email),
    },
  };
}

function parseEvent(event: unknown): Reading {
  const box = object(event);
  if (!box) return { tipo: "ignorar" };
  const name = text(box.type);
  if (box.object === "checkout.session") {
    const read = sessionOf(box);
    if (!read) return { tipo: "ignorar" };
    if (read.incompleta) return { tipo: "incompleta", eventId: "", sessionId: read.sessionId, nome: name };
    return { tipo: "pronto", eventId: "", nome: name, sessao: read.sessao };
  }
  if (!PAID_KINDS.has(name)) return { tipo: "ignorar" };
  const eventId = text(box.id);
  const data = object(box.data);
  const session = data ? object(data.object) : null;
  if (!session) return { tipo: "ignorar" };
  const read = sessionOf(session);
  if (!read || !eventId) return { tipo: "ignorar" };
  if (read.incompleta) return { tipo: "incompleta", eventId, sessionId: read.sessionId, nome: name };
  return { tipo: "pronto", eventId, nome: name, sessao: read.sessao };
}

function decideStripeCredit(input: { nome: string; sessao: ParsedSession; feePercent: number }):
  | { tipo: "ignorar" }
  | { tipo: "recusar"; motivo: "pacote" | "valor" | "conta" | "metadata" }
  | { tipo: "creditar"; creditos: number; packId: string; accountId: string } {
  if (input.nome && !PAID_KINDS.has(input.nome)) return { tipo: "ignorar" };
  if (input.sessao.paymentStatus !== "paid") return { tipo: "ignorar" };
  if (!input.sessao.accountId) return { tipo: "recusar", motivo: "conta" };
  const readItems = metadataCredits(input.sessao.priceMeta, input.sessao.productMeta);
  if (readItems === null) return { tipo: "recusar", motivo: "metadata" };
  const pack = input.sessao.priceMeta.pack || input.sessao.productMeta.pack;
  const creditPack = APPROVED_PACKS.find((p) => packMatches(p, pack, input.sessao.lookupKey, readItems));
  if (!creditPack) return { tipo: "recusar", motivo: "pacote" };
  const withFee = creditPack.usdCents + feeCents(creditPack.usdCents, input.feePercent);
  if (input.sessao.cents !== creditPack.usdCents && input.sessao.cents !== withFee) return { tipo: "recusar", motivo: "valor" };
  return { tipo: "creditar", creditos: readItems, packId: creditPack.id, accountId: input.sessao.accountId };
}

function packMatches(creditPack: ApprovedPack, pack: string, lookup: string | null, readItems: number): boolean {
  if (creditPack.id.slice("opengbp_".length) !== pack || creditPack.credits !== readItems) return false;
  if (lookup && lookup !== creditPack.id) return false;
  return true;
}

async function runCreditedHook(onCredited: CreditedHook, purchase: CreditedPurchase): Promise<void> {
  try {
    await onCredited(purchase);
  } catch (error) {
    console.error("[billing] the step after crediting failed", error);
  }
}

export async function creditAndNotify(store: CreditStore, purchase: Omit<CreditedPurchase, "balance">, reference: string, onCredited?: CreditedHook): Promise<CreditResult> {
  if (store.accountExists && !(await store.accountExists(purchase.accountId))) {
    await reportByHand("a payment came for a missing account, refund it by hand", { event: purchase.eventId, pack: purchase.packId });
    return { tipo: "ignorado" };
  }
  const applied = await store.credit({
    accountId: purchase.accountId,
    eventId: purchase.eventId,
    sessionId: purchase.sessionId,
    packId: purchase.packId,
    credits: purchase.credits,
    reference,
  });
  if (applied.kind === "ja_creditado") return { tipo: "ja_creditado", saldo: applied.balance };
  if (onCredited) await runCreditedHook(onCredited, { ...purchase, balance: applied.balance });
  return { tipo: "creditado", saldo: applied.balance, creditos: purchase.credits };
}

async function apply(store: CreditStore, eventId: string, session: ParsedSession, name: string, percent: number, onCredited?: CreditedHook): Promise<CreditResult> {
  const decision = decideStripeCredit({ nome: name, sessao: session, feePercent: percent });
  if (decision.tipo === "ignorar") return { tipo: "ignorado" };
  if (decision.tipo === "recusar") return { tipo: "recusado", motivo: decision.motivo };
  return creditAndNotify(
    store,
    {
      accountId: decision.accountId,
      eventId,
      sessionId: session.sessionId,
      packId: decision.packId,
      credits: decision.creditos,
      cents: session.cents,
      locale: session.locale,
      customerEmail: session.customerEmail,
    },
    `stripe:${eventId}`,
    onCredited,
  );
}

export async function creditCheckout(
  store: CreditStore,
  event: unknown,
  complete?: (sessionId: string) => Promise<unknown>,
  percent = 0,
  onCredited?: CreditedHook,
): Promise<CreditResult> {
  const reading = parseEvent(event);
  if (reading.tipo === "ignorar") return { tipo: "ignorado" };
  if (reading.tipo === "pronto") return apply(store, reading.eventId, reading.sessao, reading.nome, percent, onCredited);
  if (!complete) return { tipo: "recusado", motivo: "metadata" };
  const box = object(await complete(reading.sessionId));
  if (!box) return { tipo: "recusado", motivo: "metadata" };
  const read = sessionOf(box);
  if (!read || read.incompleta) return { tipo: "recusado", motivo: "metadata" };
  return apply(store, reading.eventId, read.sessao, reading.nome, percent, onCredited);
}

export async function receiveWebhook(input: {
  live?: boolean | null;
  corpo: string;
  assinatura: string | null;
  segredo: string | undefined;
  verificar: (body: string, signature: string, secret: string) => unknown;
  creditar: (event: unknown) => Promise<CreditResult>;
}): Promise<{ status: number; corpo: { creditado: boolean; saldo?: number; motivo?: string } }> {
  const secret = input.segredo?.trim() ?? "";
  if (!secret) return { status: 500, corpo: { creditado: false, motivo: "segredo" } };
  if (!input.assinatura) return { status: 400, corpo: { creditado: false, motivo: "assinatura" } };
  let stripeEvent: unknown;
  try {
    stripeEvent = input.verificar(input.corpo, input.assinatura, secret);
  } catch {
    return { status: 400, corpo: { creditado: false, motivo: "assinatura" } };
  }
  if (input.live !== undefined) {
    const livemode = object(stripeEvent)?.livemode;
    if (input.live === null) return { status: 503, corpo: { creditado: false, motivo: "chave" } };
    if (livemode === true && !input.live) return { status: 503, corpo: { creditado: false, motivo: "modo" } };
    if (livemode !== input.live) return { status: 200, corpo: { creditado: false, motivo: "modo" } };
  }
  const result = await input.creditar(stripeEvent);
  if (result.tipo === "creditado") return { status: 200, corpo: { creditado: true, saldo: result.saldo } };
  if (result.tipo === "ja_creditado") return { status: 200, corpo: { creditado: false, saldo: result.saldo, motivo: "ja_creditado" } };
  if (result.tipo === "pending") return { status: 503, corpo: { creditado: false, motivo: "purchase_pending" } };
  if (result.tipo === "recusado") return { status: 200, corpo: { creditado: false, motivo: result.motivo } };
  if (result.tipo === "reversed") return { status: 200, corpo: { creditado: false, saldo: result.saldo, motivo: result.repeated ? "already_reversed" : "reversed" } };
  return { status: 200, corpo: { creditado: false } };
}

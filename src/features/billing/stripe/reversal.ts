export const REVERSAL_EVENTS = new Set(["charge.refunded", "charge.dispute.created", "charge.dispute.closed"]);

export const RELEASED_DISPUTE_STATUSES = ["won", "warning_closed", "prevented", "released"] as const;

export const REVERSAL_MOVEMENT = "reversal";

export type ReversalKind = "refund" | "dispute" | "dispute_won" | "dispute_lost";

export const REVERSAL_ITEMS = {
  refund: "stripe_refund",
  dispute: "stripe_dispute",
  dispute_won: "stripe_dispute_won",
} as const;

export type ChargeFacts = { id: string; amount: number; amountRefunded: number; paymentIntentId: string | null };

export type Purchase = { purchaseId: string; accountId: string; credits: number };

export type OpenedDispute = { accountId: string; purchaseId: string; chargeId: string; status: string };

export type ReversalInput = {
  eventId: string;
  kind: ReversalKind;
  purchase: Purchase;
  chargeId: string;
  disputeId: string | null;
  disputeStatus: string | null;
  reversedCents: number;
  chargeCents: number;
};

export type ReversalRow = { kind: string; disputeId: string | null; reversedCents: number; chargeCents: number; claimed: number; credits: number };

export type ReversalOutcome = { applied: boolean; balance: number; credits: number };

export type ReversalStore = {
  findPurchase(ids: string[]): Promise<Purchase | null>;
  findDispute(disputeId: string): Promise<OpenedDispute | null>;
  reverse(input: ReversalInput): Promise<ReversalOutcome>;
};

export type ReversalDeps = {
  store: ReversalStore;
  charge: (chargeId: string) => Promise<ChargeFacts | null>;
  purchaseIds: (paymentIntentId: string) => Promise<string[]>;
};

export type ReversalResult = { tipo: "ignorado" } | { tipo: "pending" } | { tipo: "reversed"; saldo: number; creditos: number; repeated: boolean };

export type ReversalPlan = { claimed: number; credits: number };

export function disputeReleased(status: string): boolean {
  return (RELEASED_DISPUTE_STATUSES as readonly string[]).includes(status);
}

export function reversalShare(purchaseCredits: number, reversedCents: number, chargeCents: number): number {
  if (purchaseCredits <= 0 || reversedCents <= 0) return 0;
  if (chargeCents <= 0 || reversedCents >= chargeCents) return purchaseCredits;
  return Math.floor((purchaseCredits * reversedCents) / chargeCents);
}

function largest(values: number[]): number {
  return Math.max(0, ...values);
}

function total(rows: ReversalRow[], field: "claimed" | "credits"): number {
  return rows.reduce((sum, row) => sum + row[field], 0);
}

export function reversalTarget(purchaseCredits: number, rows: ReversalRow[]): number {
  const wonDisputes = new Set(rows.filter((row) => row.kind === "dispute_won").map((row) => row.disputeId));
  const standing = rows.filter((row) => row.disputeId === null || !wonDisputes.has(row.disputeId));
  const refundedCents = largest(standing.filter((row) => row.kind === "refund").map((row) => row.reversedCents));
  const disputes = new Map<string | null, number>();
  for (const row of standing.filter((entry) => entry.kind === "dispute")) disputes.set(row.disputeId, largest([disputes.get(row.disputeId) ?? 0, row.reversedCents]));
  const disputedCents = [...disputes.values()].reduce((sum, amount) => sum + amount, 0);
  const claimedWithoutCents = total(standing.filter((row) => row.chargeCents === 0), "claimed");
  return Math.min(purchaseCredits, claimedWithoutCents + reversalShare(purchaseCredits, refundedCents + disputedCents, largest(rows.map((row) => row.chargeCents))));
}

export function planReversal(input: {
  event: Pick<ReversalInput, "kind" | "disputeId" | "reversedCents" | "chargeCents">;
  purchaseCredits: number;
  before: ReversalRow[];
  balance: number;
}): ReversalPlan {
  const { event, before } = input;
  if (event.kind === "dispute_lost") return { claimed: 0, credits: 0 };
  const target = reversalTarget(input.purchaseCredits, [...before, { ...event, claimed: 0, credits: 0 }]);
  const claimedBefore = total(before, "claimed");
  if (event.kind === "dispute_won") {
    const taken = before.filter((row) => row.disputeId !== null && row.disputeId === event.disputeId);
    const released = Math.max(0, claimedBefore - target);
    const kept = total(taken, "claimed") - released;
    const returned = Math.min(total(before, "credits"), Math.max(0, total(taken, "credits") - kept));
    return { claimed: 0 - released, credits: 0 - returned };
  }
  const claimed = Math.max(0, target - claimedBefore);
  return { claimed, credits: Math.min(claimed, Math.max(0, input.balance)) };
}

function object(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function idOf(value: unknown): string {
  return typeof value === "string" ? value : text(object(value)?.id);
}

function cents(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function chargeFromEvent(charge: Record<string, unknown>): ChargeFacts {
  return { id: text(charge.id), amount: cents(charge.amount), amountRefunded: cents(charge.amount_refunded), paymentIntentId: idOf(charge.payment_intent) || null };
}

type PurchaseLookup = { found: "credited"; purchase: Purchase } | { found: "pending" } | { found: "none" };

async function purchaseOf(deps: ReversalDeps, charge: ChargeFacts): Promise<PurchaseLookup> {
  if (!charge.paymentIntentId) return { found: "none" };
  const ids = await deps.purchaseIds(charge.paymentIntentId);
  if (ids.length === 0) return { found: "none" };
  const purchase = await deps.store.findPurchase(ids);
  return purchase ? { found: "credited", purchase } : { found: "pending" };
}

async function purchaseOfDispute(deps: ReversalDeps, dispute: Record<string, unknown>, charge: ChargeFacts): Promise<PurchaseLookup> {
  return purchaseOf(deps, { ...charge, paymentIntentId: charge.paymentIntentId ?? (idOf(dispute.payment_intent) || null) });
}

function unknownPurchase(name: string, chargeId: string): ReversalResult {
  console.warn(`[billing] ${name} for a charge with no credited purchase`, chargeId);
  return { tipo: "ignorado" };
}

function waitForPurchase(name: string, chargeId: string): ReversalResult {
  console.warn(`[billing] ${name} arrived before the event it depends on, Stripe will retry`, chargeId);
  return { tipo: "pending" };
}

async function apply(deps: ReversalDeps, input: ReversalInput): Promise<ReversalResult> {
  const outcome = await deps.store.reverse(input);
  return { tipo: "reversed", saldo: outcome.balance, creditos: outcome.credits, repeated: !outcome.applied };
}

async function refund(deps: ReversalDeps, eventId: string, target: Record<string, unknown>): Promise<ReversalResult> {
  const charge = chargeFromEvent(target);
  if (!charge.id) return { tipo: "ignorado" };
  const lookup = await purchaseOf(deps, charge);
  if (lookup.found === "none") return unknownPurchase("charge.refunded", charge.id);
  if (lookup.found === "pending") return waitForPurchase("charge.refunded", charge.id);
  const { purchase } = lookup;
  return apply(deps, { eventId, kind: "refund", purchase, chargeId: charge.id, disputeId: null, disputeStatus: null, reversedCents: charge.amountRefunded, chargeCents: charge.amount });
}

async function openDispute(deps: ReversalDeps, eventId: string, name: string, dispute: Record<string, unknown>, status: string): Promise<ReversalResult> {
  const chargeId = idOf(dispute.charge);
  if (!chargeId) return { tipo: "ignorado" };
  const charge = await deps.charge(chargeId);
  if (!charge) return unknownPurchase(name, chargeId);
  const lookup = await purchaseOfDispute(deps, dispute, charge);
  if (lookup.found === "none") return unknownPurchase(name, chargeId);
  if (lookup.found === "pending") return waitForPurchase(name, chargeId);
  const { purchase } = lookup;
  return apply(deps, { eventId, kind: "dispute", purchase, chargeId, disputeId: text(dispute.id), disputeStatus: status, reversedCents: cents(dispute.amount), chargeCents: charge.amount });
}

async function releaseBeforeOpening(deps: ReversalDeps, dispute: Record<string, unknown>): Promise<ReversalResult> {
  const chargeId = idOf(dispute.charge);
  const charge = chargeId ? await deps.charge(chargeId) : null;
  if (!charge) return { tipo: "ignorado" };
  const lookup = await purchaseOfDispute(deps, dispute, charge);
  return lookup.found === "none" ? { tipo: "ignorado" } : waitForPurchase("charge.dispute.closed", chargeId);
}

async function closeDispute(deps: ReversalDeps, eventId: string, dispute: Record<string, unknown>): Promise<ReversalResult> {
  const disputeId = text(dispute.id);
  const status = text(dispute.status);
  const released = disputeReleased(status);
  const opened = await deps.store.findDispute(disputeId);
  if (!opened) return released ? releaseBeforeOpening(deps, dispute) : openDispute(deps, eventId, "charge.dispute.closed", dispute, status);
  const purchase = await deps.store.findPurchase([opened.purchaseId]);
  if (!purchase) return unknownPurchase("charge.dispute.closed", opened.chargeId);
  return apply(deps, { eventId, kind: released ? "dispute_won" : "dispute_lost", purchase, chargeId: opened.chargeId, disputeId, disputeStatus: status, reversedCents: 0, chargeCents: 0 });
}

export async function handleReversal(deps: ReversalDeps, name: string, eventId: string, target: Record<string, unknown>): Promise<ReversalResult> {
  if (name === "charge.refunded") return refund(deps, eventId, target);
  if (!text(target.id)) return { tipo: "ignorado" };
  if (name === "charge.dispute.created") return openDispute(deps, eventId, name, target, text(target.status) || "needs_response");
  if (name === "charge.dispute.closed") return closeDispute(deps, eventId, target);
  return { tipo: "ignorado" };
}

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
  share: number;
};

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

export type ReversalResult = { tipo: "ignorado" } | { tipo: "reversed"; saldo: number; creditos: number; repeated: boolean };

export type ReversalPlan = { claimed: number; credits: number };

export function disputeReleased(status: string): boolean {
  return (RELEASED_DISPUTE_STATUSES as readonly string[]).includes(status);
}

export function reversalShare(purchaseCredits: number, reversedCents: number, chargeCents: number): number {
  if (purchaseCredits <= 0 || reversedCents <= 0) return 0;
  if (chargeCents <= 0 || reversedCents >= chargeCents) return purchaseCredits;
  return Math.floor((purchaseCredits * reversedCents) / chargeCents);
}

export function planReversal(input: {
  kind: ReversalKind;
  share: number;
  claimedBefore: number;
  balance: number;
  disputeTaken: ReversalPlan | null;
}): ReversalPlan {
  if (input.kind === "dispute_lost") return { claimed: 0, credits: 0 };
  if (input.kind === "dispute_won") {
    if (!input.disputeTaken) return { claimed: 0, credits: 0 };
    return { claimed: -input.disputeTaken.claimed, credits: -input.disputeTaken.credits };
  }
  const claimed = Math.max(0, input.share - input.claimedBefore);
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

async function purchaseOf(deps: ReversalDeps, charge: ChargeFacts): Promise<Purchase | null> {
  if (!charge.paymentIntentId) return null;
  const ids = await deps.purchaseIds(charge.paymentIntentId);
  return ids.length === 0 ? null : deps.store.findPurchase(ids);
}

function unknownPurchase(name: string, chargeId: string): ReversalResult {
  console.warn(`[billing] ${name} for a charge with no credited purchase`, chargeId);
  return { tipo: "ignorado" };
}

async function apply(deps: ReversalDeps, input: ReversalInput): Promise<ReversalResult> {
  const outcome = await deps.store.reverse(input);
  return { tipo: "reversed", saldo: outcome.balance, creditos: outcome.credits, repeated: !outcome.applied };
}

async function refund(deps: ReversalDeps, eventId: string, target: Record<string, unknown>): Promise<ReversalResult> {
  const charge = chargeFromEvent(target);
  if (!charge.id) return { tipo: "ignorado" };
  const purchase = await purchaseOf(deps, charge);
  if (!purchase) return unknownPurchase("charge.refunded", charge.id);
  const share = reversalShare(purchase.credits, charge.amountRefunded, charge.amount);
  return apply(deps, { eventId, kind: "refund", purchase, chargeId: charge.id, disputeId: null, disputeStatus: null, share });
}

async function openDispute(deps: ReversalDeps, eventId: string, name: string, dispute: Record<string, unknown>, status: string): Promise<ReversalResult> {
  const chargeId = idOf(dispute.charge);
  if (!chargeId) return { tipo: "ignorado" };
  const charge = await deps.charge(chargeId);
  if (!charge) return unknownPurchase(name, chargeId);
  const purchase = await purchaseOf(deps, { ...charge, paymentIntentId: charge.paymentIntentId ?? (idOf(dispute.payment_intent) || null) });
  if (!purchase) return unknownPurchase(name, chargeId);
  const share = reversalShare(purchase.credits, Math.min(charge.amount, charge.amountRefunded + cents(dispute.amount)), charge.amount);
  return apply(deps, { eventId, kind: "dispute", purchase, chargeId, disputeId: text(dispute.id), disputeStatus: status, share });
}

async function closeDispute(deps: ReversalDeps, eventId: string, dispute: Record<string, unknown>): Promise<ReversalResult> {
  const disputeId = text(dispute.id);
  const status = text(dispute.status);
  const released = disputeReleased(status);
  const opened = await deps.store.findDispute(disputeId);
  if (!opened) return released ? { tipo: "ignorado" } : openDispute(deps, eventId, "charge.dispute.closed", dispute, status);
  const purchase = await deps.store.findPurchase([opened.purchaseId]);
  if (!purchase) return unknownPurchase("charge.dispute.closed", opened.chargeId);
  return apply(deps, { eventId, kind: released ? "dispute_won" : "dispute_lost", purchase, chargeId: opened.chargeId, disputeId, disputeStatus: status, share: 0 });
}

export async function handleReversal(deps: ReversalDeps, name: string, eventId: string, target: Record<string, unknown>): Promise<ReversalResult> {
  if (name === "charge.refunded") return refund(deps, eventId, target);
  if (!text(target.id)) return { tipo: "ignorado" };
  if (name === "charge.dispute.created") return openDispute(deps, eventId, name, target, text(target.status) || "needs_response");
  if (name === "charge.dispute.closed") return closeDispute(deps, eventId, target);
  return { tipo: "ignorado" };
}

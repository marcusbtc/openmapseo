import "server-only";

import type { Chargeable } from "@/features/billing/credits/source";
import { joinsAsMain } from "@/features/businesses/new-business";
import { callDataForSeo, businessInfoRequest, dataForSeoCredentials } from "@/platform/dataforseo/client";
import { db, isSqlite } from "@/platform/db/db";
import { leavesOpenRun, type ChargeReference, type DirectReference } from "@/features/gbp/charge-kinds";
import type { Credits } from "@/features/gbp/money";
import { identityFromDataForSeo, manualIdentity, type ProfileIdentity } from "@/features/gbp/identity";
import { chargeState, decideSpend, decideTopUp, LOCK_BALANCE_ROW, REFUND_REASONS, refundTarget, type LedgerEntry } from "@/features/gbp/ledger";
import { readMapsLink, queryName } from "@/features/gbp/maps";
import { closeRun, openRun } from "@/features/gbp/open-runs";
import { quote, type PriceItem } from "@/features/gbp/prices";
import { paymentsHeld } from "@/features/billing/stripe/reversal-store";

export type ProfileView = ProfileIdentity & {
  id: string;
  favorite: boolean;
  costMicroUsd: number;
  atualizadaEm: Date;
};

export type ConnectCode = "vazio" | "link" | "saldo";
export type WarningCode = "consulta_falhou";

export type ConnectResult =
  | { ok: true; profile: ProfileView; warning: string | null; warningCode: WarningCode | null; credits: Credits }
  | { ok: false; mensagem: string; codigo: ConnectCode };

function vista(row: {
  id: string;
  name: string;
  city: string | null;
  mapsLink: string | null;
  placeId: string | null;
  cid: string | null;
  address: string | null;
  phone: string | null;
  site: string | null;
  category: string | null;
  categoriesJson: string;
  claimed: boolean | null;
  ratingHundredths: number | null;
  reviewCount: number | null;
  source: string;
  favorite: boolean;
  costMicroUsd: number;
  updatedAt: Date;
}): ProfileView {
  let extraCategories: string[] = [];
  try {
    const stored = JSON.parse(row.categoriesJson);
    if (Array.isArray(stored)) extraCategories = stored.filter((c): c is string => typeof c === "string");
  } catch {
    extraCategories = [];
  }
  return {
    id: row.id,
    nome: row.name,
    cidade: row.city,
    endereco: row.address,
    telefone: row.phone,
    site: row.site,
    categoria: row.category,
    categoriasAdicionais: extraCategories,
    placeId: row.placeId,
    cid: row.cid,
    linkMaps: row.mapsLink,
    reivindicado: row.claimed,
    notaCentesimos: row.ratingHundredths,
    totalAvaliacoes: row.reviewCount,
    origem: row.source === "dataforseo" || row.source === "google_empresa" ? row.source : "manual",
    favorite: row.favorite,
    costMicroUsd: row.costMicroUsd,
    atualizadaEm: row.updatedAt,
  };
}

async function currentBalance(accountId: string): Promise<number> {
  const row = await db.creditBalance.findUnique({ where: { accountId } });
  return row?.balance ?? 0;
}

export async function readPanel(accountId: string, profileId: string | null): Promise<{ balance: number; profile: ProfileView | null }> {
  const [balance, row] = await Promise.all([currentBalance(accountId), profileId ? db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true } }) : null]);
  return { balance, profile: row ? vista(row) : null };
}

export async function connectProfile(
  accountId: string,
  input: { nome: string; cidade: string; link: string },
  options: { makeMain: boolean },
): Promise<ConnectResult> {
  const name = input.nome.trim();
  const city = input.cidade.trim();
  const link = input.link.trim();
  if (name.length < 2 && !link) return { ok: false, mensagem: "Enter a name or paste a Maps link.", codigo: "vazio" };
  const mapsHint = link ? readMapsLink(link) : null;
  if (link && !mapsHint) return { ok: false, mensagem: "That link is not a Google Maps link.", codigo: "link" };

  let identity = manualIdentity({
    nome: name,
    cidade: city || null,
    linkMaps: link || null,
    mapsHint,
  });
  let costMicroUsd = 0;
  let warning: string | null = null;
  let warningCode: WarningCode | null = null;
  const access = dataForSeoCredentials();
  const keyword = queryName(name, mapsHint);
  if (access && keyword) {
    const requested = businessInfoRequest(keyword, city || null);
    const response = await callDataForSeo(requested, { fetch, access });
    costMicroUsd = response.registro.costMicroUsd;
    await db.providerCall.create({
      data: {
        accountId,
        provider: "dataforseo",
        endpoint: response.registro.endpoint,
        costMicroUsd: response.registro.costMicroUsd,
        credits: quote("conectar"),
        httpStatus: response.registro.statusHttp,
        taskId: response.registro.taskId,
        error: response.registro.error,
      },
    });
    if (response.registro.ok) identity = identityFromDataForSeo(response.body, identity);
    else {
      warning = "The paid lookup did not return. The card keeps what you typed.";
      warningCode = "consulta_falhou";
    }
  }

  const charged = quote("conectar");
  const reference = `conectar:${identity.placeId ?? identity.cid ?? identity.nome}:${Date.now()}`;

  const profile = await db.$transaction(async (tx) => {
    const balanceRow = await tx.creditBalance.upsert({
      where: { accountId },
      update: LOCK_BALANCE_ROW,
      create: { accountId, balance: 0 },
    });
    const existing = await tx.creditMovement.findUnique({ where: { accountId_reference: { accountId, reference } } });
    const decision = decideSpend({ balance: balanceRow.balance, referenceExists: Boolean(existing), credits: charged, held: await paymentsHeld(tx, accountId) });
    if (decision.kind === "insuficiente") return null;
    if (decision.kind === "lancar" && decision.credits > 0) {
      await tx.creditBalance.update({ where: { accountId }, data: { balance: decision.balanceAfter } });
      await tx.creditMovement.create({
        data: {
          accountId,
          type: "gasto",
          credits: -decision.credits,
          item: "conectar",
          reference,
          balanceAfter: decision.balanceAfter,
        },
      });
    }
    const favorite = await joinsAsMain(tx, accountId, options.makeMain);
    return tx.googleProfile.create({
      data: {
        accountId,
        name: identity.nome,
        city: identity.cidade,
        mapsLink: identity.linkMaps,
        placeId: identity.placeId,
        cid: identity.cid,
        address: identity.endereco,
        phone: identity.telefone,
        site: identity.site,
        category: identity.categoria,
        categoriesJson: JSON.stringify(identity.categoriasAdicionais),
        claimed: identity.reivindicado,
        ratingHundredths: identity.notaCentesimos,
        reviewCount: identity.totalAvaliacoes,
        source: identity.origem,
        favorite,
        costMicroUsd,
      },
    });
  });

  if (!profile) return { ok: false, mensagem: "Not enough credits.", codigo: "saldo" };
  return { ok: true, profile: vista(profile), warning, warningCode, credits: charged };
}

export type Spent = { ok: true; balance: number; charged: number } | { ok: false; codigo: "insuficiente"; balance: number; requested: number };

export async function spendCredits<I extends PriceItem>(accountId: string, item: I, quantity: number, reference: DirectReference<I>, charge: Chargeable): Promise<Spent> {
  if (charge.source !== "real") throw new TypeError("source");
  return bookCharge(accountId, item, quote(item, quantity), reference);
}

export async function bookCharge(accountId: string, item: string, credits: number, reference: ChargeReference): Promise<Spent> {
  return db.$transaction(async (tx) => {
    const balanceRow = await tx.creditBalance.upsert({
      where: { accountId },
      update: LOCK_BALANCE_ROW,
      create: { accountId, balance: 0 },
    });
    const attempt = chargeState(reference, await chargeEntries(tx, accountId, reference));
    const decision = decideSpend({ balance: balanceRow.balance, referenceExists: attempt.open, credits, held: await paymentsHeld(tx, accountId) });
    if (decision.kind === "insuficiente") return { ok: false as const, codigo: "insuficiente" as const, balance: decision.balance, requested: decision.requested };
    if (decision.kind === "ja_lancado") return { ok: true as const, balance: decision.balance, charged: 0 };
    if (decision.credits > 0) {
      await tx.creditBalance.update({ where: { accountId }, data: { balance: decision.balanceAfter } });
      await tx.creditMovement.create({
        data: {
          accountId,
          type: "gasto",
          credits: -decision.credits,
          item,
          reference: attempt.next,
          balanceAfter: decision.balanceAfter,
        },
      });
      if (leavesOpenRun(reference)) await openRun(tx, accountId, reference);
    }
    return { ok: true as const, balance: decision.balanceAfter, charged: decision.credits };
  });
}

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

function chargeEntries(tx: Pick<Tx, "creditMovement">, accountId: string, reference: string): Promise<LedgerEntry[]> {
  const exact = [reference, ...REFUND_REASONS.map((reason) => `${reason}:${reference}`)];
  return tx.creditMovement.findMany({
    where: { accountId, OR: exact.flatMap((r) => [{ reference: r }, { reference: { startsWith: likeLiteral(`${r}#`) } }]) },
    select: { reference: true, credits: true },
  });
}

function likeLiteral(text: string): string {
  return isSqlite() ? text : text.replace(/[\\%_]/g, "\\$&");
}

export async function refundCharge(accountId: string, item: string, credits: number, refundReference: string): Promise<void> {
  if (credits <= 0) return;
  const { reason, charge } = refundTarget(refundReference);
  await db.$transaction(async (tx) => {
    const balanceRow = await tx.creditBalance.upsert({ where: { accountId }, update: LOCK_BALANCE_ROW, create: { accountId, balance: 0 } });
    const entries = await chargeEntries(tx, accountId, charge);
    const reference = `${reason}:${chargeState(charge, entries).latest}`;
    if (entries.some((entry) => entry.reference === reference)) return;
    const after = balanceRow.balance + credits;
    await tx.creditBalance.update({ where: { accountId }, data: { balance: after } });
    await tx.creditMovement.create({ data: { accountId, type: "reembolso", credits, item, reference, balanceAfter: after } });
    if (leavesOpenRun(charge)) await closeRun(tx, accountId, charge);
  });
}

export async function refundUndeliveredCharge(accountId: string, reference: string, chargedBefore: Date): Promise<number> {
  return db.$transaction(async (tx) => {
    const balanceRow = await tx.creditBalance.upsert({ where: { accountId }, update: LOCK_BALANCE_ROW, create: { accountId, balance: 0 } });
    const entries = await chargeEntries(tx, accountId, reference);
    const { open, latest } = chargeState(reference, entries);
    if (!open || entries.some((entry) => REFUND_REASONS.some((reason) => entry.reference === `${reason}:${latest}`))) return 0;
    const charge = await tx.creditMovement.findUnique({ where: { accountId_reference: { accountId, reference: latest } } });
    if (!charge || charge.credits >= 0 || charge.createdAt >= chargedBefore) return 0;
    const credits = -charge.credits;
    const after = balanceRow.balance + credits;
    await tx.creditBalance.update({ where: { accountId }, data: { balance: after } });
    await tx.creditMovement.create({ data: { accountId, type: "reembolso", credits, item: charge.item, reference: `${REFUND_REASONS[0]}:${latest}`, balanceAfter: after } });
    if (leavesOpenRun(reference)) await closeRun(tx, accountId, reference);
    return credits;
  });
}

export async function confirmTopUp(topUpId: string): Promise<{ ok: true; balance: number; alreadyConfirmed: boolean } | { ok: false; mensagem: string }> {
  try {
    return await db.$transaction(async (tx) => {
      const topUp = await tx.creditTopUp.findUnique({ where: { id: topUpId } });
      const balanceRow = topUp
        ? await tx.creditBalance.upsert({
            where: { accountId: topUp.accountId },
            update: LOCK_BALANCE_ROW,
            create: { accountId: topUp.accountId, balance: 0 },
          })
        : null;
      const decision = decideTopUp({
        exists: Boolean(topUp),
        confirmed: topUp?.status === "confirmada",
        balance: balanceRow?.balance ?? 0,
        credits: topUp?.credits ?? 0,
      });
      if (decision.kind === "ausente" || !topUp) return { ok: false as const, mensagem: "Recarga não encontrada." };
      if (decision.kind === "ja_confirmada") return { ok: true as const, balance: decision.balance, alreadyConfirmed: true };
      await tx.creditBalance.update({ where: { accountId: topUp.accountId }, data: { balance: decision.balanceAfter } });
      await tx.creditMovement.create({
        data: {
          accountId: topUp.accountId,
          type: "recarga",
          credits: decision.credits,
          item: topUp.packId,
          reference: `recarga:${topUp.id}`,
          balanceAfter: decision.balanceAfter,
        },
      });
      await tx.creditTopUp.update({ where: { id: topUp.id }, data: { status: "confirmada", confirmedAt: new Date() } });
      return { ok: true as const, balance: decision.balanceAfter, alreadyConfirmed: false };
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("Unique constraint") || msg.includes("unique")) {
      const topUp = await db.creditTopUp.findUnique({ where: { id: topUpId } });
      if (!topUp) return { ok: false, mensagem: "Recarga não encontrada." };
      return { ok: true, balance: await currentBalance(topUp.accountId), alreadyConfirmed: true };
    }
    throw e;
  }
}

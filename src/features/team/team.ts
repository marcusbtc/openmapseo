import "server-only";

import { revokeKeysOfPerson } from "@/features/account-api/keys";
import type { Prisma } from "@/generated/prisma/client";
import { randomToken, sha256 } from "@/platform/crypto/crypto";
import { db } from "@/platform/db/db";

import { inviteState, readRole, readProfilesJson, asksClients, rejectChange, INVITE_TTL_MS, type InviteState, type RejectionReason, type TeamRole } from "@/platform/auth/roles";

export type Member = {
  id: string;
  name: string;
  email: string;
  photo: string | null;
  role: TeamRole;
  profiles: string[];
  since: Date;
};

export type InviteView = { id: string; email: string; role: TeamRole; profiles: string[]; state: InviteState; expiresAt: Date; createdAt: Date };

export type ClientOption = { id: string; name: string; city: string | null };

export async function readTeam(accountId: string): Promise<{ members: Member[]; invites: InviteView[]; clients: ClientOption[] }> {
  const now = new Date();
  const [users, invites, clients] = await Promise.all([
    db.user.findMany({
      where: { accountId },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, lastName: true, email: true, profilePhoto: true, role: true, createdAt: true, profileAccesses: { select: { profileId: true } } },
    }),
    db.teamInvite.findMany({ where: { accountId, acceptedAt: null }, orderBy: { createdAt: "desc" }, take: 200 }),
    db.googleProfile.findMany({ where: { accountId, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, city: true } }),
  ]);
  return {
    members: users.map((u) => {
      const role = readRole(u.role);
      return {
        id: u.id,
        name: [u.name, u.lastName].filter(Boolean).join(" "),
        email: u.email,
        photo: u.profilePhoto,
        role: role,
        profiles: asksClients(role) ? u.profileAccesses.map((a) => a.profileId) : [],
        since: u.createdAt,
      };
    }),
    invites: invites.map((c) => ({
      id: c.id,
      email: c.email,
      role: readRole(c.role),
      profiles: readProfilesJson(c.profilesJson),
      state: inviteState(c, now),
      expiresAt: c.expiresAt,
      createdAt: c.createdAt,
    })),
    clients,
  };
}

async function validProfiles(accountId: string, role: TeamRole, ids: readonly string[]): Promise<string[]> {
  if (!asksClients(role) || ids.length === 0) return [];
  const rows = await db.googleProfile.findMany({ where: { accountId, active: true, id: { in: [...new Set(ids)].slice(0, 5000) } }, select: { id: true } });
  return rows.map((l) => l.id);
}

export type InviteResult = { ok: true; token: string; id: string } | { ok: false; codigo: "ja_membro" | "email_em_uso" | "sem_clientes" };

export async function createInvite(accountId: string, createdById: string, email: string, role: TeamRole, profiles: readonly string[]): Promise<InviteResult> {
  const existing = await db.user.findUnique({ where: { email }, select: { accountId: true } });
  if (existing) return { ok: false, codigo: existing.accountId === accountId ? "ja_membro" : "email_em_uso" };
  const validItems = await validProfiles(accountId, role, profiles);
  if (asksClients(role) && validItems.length === 0) return { ok: false, codigo: "sem_clientes" };
  const token = randomToken(32);
  const data = { role, profilesJson: JSON.stringify(validItems), hash: sha256(token), createdById, expiresAt: new Date(Date.now() + INVITE_TTL_MS) };
  const c = await db.$transaction(async (tx) => {
    await tx.teamInvite.deleteMany({ where: { accountId, email, acceptedAt: null } });
    return tx.teamInvite.create({ data: { accountId, email, ...data } });
  });
  return { ok: true, token, id: c.id };
}

export async function revokeInvite(accountId: string, id: string): Promise<void> {
  await db.teamInvite.deleteMany({ where: { id, accountId, acceptedAt: null } });
}

export type OpenInvite = { id: string; email: string; role: TeamRole; accountName: string };

export async function openInvite(token: string): Promise<OpenInvite | null> {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) return null;
  const c = await db.teamInvite.findUnique({ where: { hash: sha256(token) }, include: { account: { select: { name: true, agencyBrand: { select: { name: true } } } } } });
  if (!c || inviteState(c, new Date()) !== "pendente") return null;
  return { id: c.id, email: c.email, role: readRole(c.role), accountName: c.account.agencyBrand?.name || c.account.name };
}

export type MemberResult = { ok: true } | { ok: false; codigo: RejectionReason | "nao_achou" | "sem_clientes" };

function lockAccount(tx: Prisma.TransactionClient, accountId: string) {
  return tx.$executeRaw`UPDATE contas SET nome = nome WHERE id = ${accountId}`;
}

async function teamSummary(tx: Prisma.TransactionClient, accountId: string) {
  const rows = await tx.user.findMany({ where: { accountId }, select: { id: true, role: true } });
  return rows.map((l) => ({ id: l.id, papel: readRole(l.role) }));
}

function changeTeam(accountId: string, who: string, target: string, role: TeamRole | null, write: (tx: Prisma.TransactionClient) => Promise<MemberResult>): Promise<MemberResult> {
  return db.$transaction(async (tx) => {
    await lockAccount(tx, accountId);
    const team = await teamSummary(tx, accountId);
    if (!team.some((m) => m.id === target)) return { ok: false, codigo: "nao_achou" };
    const rejection = rejectChange(team, who, target, role);
    if (rejection) return { ok: false, codigo: rejection };
    return write(tx);
  });
}

export async function updateMember(accountId: string, who: string, target: string, role: TeamRole, profiles: readonly string[]): Promise<MemberResult> {
  const validItems = await validProfiles(accountId, role, profiles);
  return changeTeam(accountId, who, target, role, async (tx) => {
    if (asksClients(role) && validItems.length === 0) return { ok: false, codigo: "sem_clientes" };
    await tx.user.update({ where: { id: target }, data: { role } });
    await tx.profileAccess.deleteMany({ where: { userId: target } });
    for (const profileId of validItems) await tx.profileAccess.create({ data: { userId: target, profileId } });
    return { ok: true };
  });
}

export function removeMember(accountId: string, who: string, target: string): Promise<MemberResult> {
  return changeTeam(accountId, who, target, null, async (tx) => {
    await revokeKeysOfPerson(tx, accountId, target);
    await tx.user.deleteMany({ where: { id: target, accountId } });
    return { ok: true };
  });
}

export async function ownersByProfile(accountId: string): Promise<Map<string, string[]>> {
  const rows = await db.profileAccess.findMany({ where: { user: { accountId } }, select: { profileId: true, user: { select: { name: true } } } });
  const map = new Map<string, string[]>();
  for (const l of rows) map.set(l.profileId, [...(map.get(l.profileId) ?? []), l.user.name]);
  return map;
}

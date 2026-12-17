import { createHash } from "node:crypto";

import { asksClients, inviteState, readProfilesJson, readRole } from "@/features/team/roles";
import type { PrismaClient } from "@/generated/prisma/client";
import { SIGN_IN_ERRORS, type NewPerson, type Placement, type Provisioning } from "@/platform/auth/better-auth";

import { INVITE_COOKIE, readCookie } from "./cookies";
import { signupOpen } from "./signup";

export type Admission = "invite" | "owner" | "closed";

export function admission(input: { installed: boolean; open: boolean; invited: boolean }): Admission {
  if (input.invited) return "invite";
  if (!input.installed || input.open) return "owner";
  return "closed";
}

type InviteRow = { id: string; accountId: string; email: string; role: string; profilesJson: string; hash: string; acceptedAt: Date | null; expiresAt: Date };

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export function chosenInvite<T extends InviteRow>(invites: T[], preferredHash: string | null, now = new Date()): T | null {
  const open = invites.filter((invite) => inviteState(invite, now) === "pendente");
  return open.find((invite) => invite.hash === preferredHash) ?? open.sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime())[0] ?? null;
}

export function createProvisioning(db: PrismaClient, open: () => boolean = signupOpen): Provisioning {
  const invitedHash = (cookieHeader: string | null) => {
    const token = readCookie(cookieHeader, INVITE_COOKIE);
    return token ? tokenHash(token) : null;
  };

  const pendingInvites = (email: string) => db.teamInvite.findMany({ where: { email, acceptedAt: null } });

  async function refusal(person: NewPerson, cookieHeader: string | null): Promise<string | null> {
    const hash = invitedHash(cookieHeader);
    if (hash) {
      const asked = await db.teamInvite.findUnique({ where: { hash } });
      if (asked && inviteState(asked, new Date()) === "pendente" && asked.email !== person.email) return SIGN_IN_ERRORS.inviteMismatch;
    }
    const invited = chosenInvite(await pendingInvites(person.email), hash) !== null;
    const installed = (await db.user.count()) > 0;
    return admission({ installed, open: open(), invited }) === "closed" ? SIGN_IN_ERRORS.closed : null;
  }

  async function claimInvite(person: NewPerson, cookieHeader: string | null): Promise<Placement | null> {
    const invite = chosenInvite(await pendingInvites(person.email), invitedHash(cookieHeader));
    if (!invite) return null;
    const claimed = await db.teamInvite.updateMany({ where: { id: invite.id, acceptedAt: null }, data: { acceptedAt: new Date() } });
    if (claimed.count !== 1) return null;
    return { accountId: invite.accountId, role: readRole(invite.role) };
  }

  async function place(person: NewPerson, cookieHeader: string | null): Promise<Placement> {
    const invited = await claimInvite(person, cookieHeader);
    if (invited) return invited;
    const account = await db.account.create({ data: { name: person.name, email: person.email }, select: { id: true } });
    return { accountId: account.id, role: "dono" };
  }

  async function welcome(user: { id: string; email: string; accountId: string }): Promise<void> {
    const invite = await db.teamInvite.findFirst({ where: { email: user.email, accountId: user.accountId, acceptedAt: { not: null } }, orderBy: { acceptedAt: "desc" } });
    if (!invite) return;
    const role = readRole(invite.role);
    const ids = asksClients(role) ? readProfilesJson(invite.profilesJson) : [];
    if (ids.length === 0) return;
    const profiles = await db.googleProfile.findMany({ where: { accountId: user.accountId, id: { in: ids } }, select: { id: true } });
    for (const profile of profiles) await db.profileAccess.create({ data: { userId: user.id, profileId: profile.id } });
  }

  return { refusal, place, welcome };
}

import type { TeamRole } from "@/platform/auth/roles";

export type MemberView = { id: string; name: string; email: string; photo: string | null; role: TeamRole; clientIds: string[]; keyCount: number };
export type InviteRow = { id: string; email: string; role: TeamRole; clientIds: string[]; expired: boolean; until: string };
export type ClientView = { id: string; name: string; city: string | null };

export type NextStep = { kind: "noClients"; member: MemberView } | { kind: "expired"; invite: InviteRow } | { kind: "waiting"; count: number } | null;

export function nextStep(limited: readonly MemberView[], invites: readonly InviteRow[], clients: readonly ClientView[]): NextStep {
  const active = new Set(clients.map((client) => client.id));
  const member = clients.length ? limited.find((m) => !m.clientIds.some((id) => active.has(id))) : undefined;
  if (member) return { kind: "noClients", member };
  const invite = invites.find((i) => i.expired);
  if (invite) return { kind: "expired", invite };
  return invites.length ? { kind: "waiting", count: invites.length } : null;
}

export const firstName = (name: string) => name.split(" ")[0] || name;

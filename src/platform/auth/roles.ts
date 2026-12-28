export const ROLES = ["dono", "gerente", "analista", "leitor"] as const;
export type TeamRole = (typeof ROLES)[number];

export type Permission = "gerirEquipe" | "gerirConta" | "escrever" | "verTodos";

const RULES: Record<TeamRole, readonly Permission[]> = {
  dono: ["gerirEquipe", "gerirConta", "escrever", "verTodos"],
  gerente: ["gerirConta", "escrever", "verTodos"],
  analista: ["escrever"],
  leitor: [],
};

export function readRole(value: string | null | undefined): TeamRole {
  return (ROLES as readonly string[]).includes(value ?? "") ? (value as TeamRole) : "leitor";
}

export function can(role: TeamRole, permission: Permission): boolean {
  return RULES[role].includes(permission);
}

export function restricted(role: TeamRole): boolean {
  return !can(role, "verTodos");
}

const ROUTES: Array<{ prefix: string; permission: Permission }> = [
  { prefix: "/app/team", permission: "gerirEquipe" },
  { prefix: "/app/brand", permission: "gerirConta" },
  { prefix: "/app/clients", permission: "gerirConta" },
  { prefix: "/app/connections", permission: "gerirConta" },
  { prefix: "/app/alerts", permission: "gerirConta" },
  { prefix: "/app/credits", permission: "gerirConta" },
  { prefix: "/api/app/connect", permission: "gerirConta" },
];

export function routePermission(path: string): Permission | null {
  const clean = path.split(/[?#]/)[0] ?? path;
  return ROUTES.find((r) => clean === r.prefix || clean.startsWith(`${r.prefix}/`))?.permission ?? null;
}

export function allowedRoute(role: TeamRole, path: string): boolean {
  const p = routePermission(path);
  return p === null || can(role, p);
}

export function visibleProfiles(role: TeamRole, released: readonly string[], activeItems: readonly string[]): string[] | null {
  if (!restricted(role)) return null;
  const set = new Set(released);
  return activeItems.filter((id) => set.has(id));
}

export function sees(profiles: readonly string[] | null, profileId: string): boolean {
  return profiles === null || profiles.includes(profileId);
}

export type MemberSummary = { id: string; role: TeamRole };

export type RejectionReason = "ultimo_dono" | "a_si_mesmo";

export function rejectChange(team: readonly MemberSummary[], who: string, target: string, newItem: TeamRole | null): RejectionReason | null {
  if (who === target) return "a_si_mesmo";
  const current = team.find((m) => m.id === target);
  if (!current) return null;
  const staysOwner = newItem === "dono";
  if (current.role === "dono" && !staysOwner && team.filter((m) => m.role === "dono").length <= 1) return "ultimo_dono";
  return null;
}

export function asksClients(role: TeamRole): boolean {
  return restricted(role);
}

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type InviteState = "pendente" | "aceito" | "vencido";

export function inviteState(c: { acceptedAt: Date | null; expiresAt: Date }, now: Date): InviteState {
  if (c.acceptedAt) return "aceito";
  return c.expiresAt.getTime() <= now.getTime() ? "vencido" : "pendente";
}

export function readProfilesJson(text: string): string[] {
  try {
    const v: unknown = JSON.parse(text);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 64).slice(0, 5000) : [];
  } catch {
    return [];
  }
}

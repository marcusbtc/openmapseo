import "server-only";

import { roleOf } from "@/platform/auth/admin-role";
import { sessionUser } from "@/platform/auth/session";

export type AuthSession = {
  user: { id: string; accountId: string; name: string; email: string; role: UserRole };
};

type UserRole = "CLIENT_ADMIN" | "SUPER_ADMIN";

export async function auth(): Promise<AuthSession | null> {
  const u = await sessionUser();
  if (!u) return null;
  return { user: { id: u.id, accountId: u.accountId, name: u.name, email: u.email, role: roleOf(u.email) } };
}

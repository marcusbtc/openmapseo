import "server-only";

import { hasPermission } from "@/features/team/scope";
import { auth } from "@/platform/auth/auth";

export async function canSchedule(): Promise<boolean> {
  const session = await auth();
  const role = session?.user?.role;
  return (role === "CLIENT_ADMIN" || role === "SUPER_ADMIN") && (await hasPermission("gerirConta"));
}

import { roleOf } from "@/platform/auth/admin-role";

export function accountWithAdmin(emails: readonly string[]): boolean {
  return emails.some((email) => roleOf(email) === "SUPER_ADMIN");
}

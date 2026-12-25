
export function roleOf(email: string): "CLIENT_ADMIN" | "SUPER_ADMIN" {
  const list = (process.env.OPENMAPSEO_ADMINS ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase()) ? "SUPER_ADMIN" : "CLIENT_ADMIN";
}

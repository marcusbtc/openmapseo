export function configuredBaseUrl(): string | undefined {
  const value = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  return value || undefined;
}

export function secureCookies(base = configuredBaseUrl()): boolean {
  return process.env.NODE_ENV === "production" && !base?.startsWith("http://");
}

export function laxCookie(maxAge: number, extra: { httpOnly?: boolean } = {}) {
  return { path: "/", maxAge, sameSite: "lax" as const, secure: secureCookies(), ...extra };
}

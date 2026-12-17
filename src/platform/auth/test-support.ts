import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type GoogleProfile = { sub: string; email: string; email_verified: boolean; name?: string; picture?: string };

export const TEST_BASE = "https://oms.example";
export const GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";

const requestStub = new URL("./request-stub.ts", import.meta.url).href;

export function stubNextRequest(): void {
  registerHooks({
    resolve: (specifier, context, nextResolve) => {
      if (specifier === "next/headers") return nextResolve(requestStub, context);
      return nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context);
    },
  });
}

export function prepareDatabase(prefix: string): { directory: string; root: string } {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const directory = mkdtempSync(path.join(tmpdir(), prefix));
  const database = path.join(directory, "app.db");
  const local = path.join(root, "dados", "app.db");
  process.env.DATABASE_URL = `file:${database}`;
  if (existsSync(local)) copyFileSync(local, database);
  execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, stdio: "ignore" });
  return { directory, root };
}

export function setTestEnvironment(): void {
  process.env.APP_URL = TEST_BASE;
  process.env.BETTER_AUTH_SECRET = "test-secret-for-better-auth-0123456789abcdef";
  process.env.GOOGLE_OAUTH_CLIENT_ID = GOOGLE_CLIENT_ID;
  process.env.GOOGLE_OAUTH_CLIENT_SECRET = "test-google-secret";
  process.env.OPEN_SIGNUP = "1";
  delete process.env.BILLING;
  delete process.env.OAUTH_BASE_URL;
  delete process.env.OPENMAPSEO_ADMINS;
}

function base64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function fakeIdToken(profile: GoogleProfile): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: "https://accounts.google.com", aud: GOOGLE_CLIENT_ID, iat: now, exp: now + 3600, ...profile };
  return `${base64url({ alg: "RS256", kid: "test", typ: "JWT" })}.${base64url(claims)}.signature`;
}

export function fakeGoogle(profile: () => GoogleProfile): void {
  const real = globalThis.fetch;
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      return Response.json({ access_token: "google-access", token_type: "Bearer", expires_in: 3600, scope: "openid email profile", id_token: fakeIdToken(profile()) });
    }
    if (url.startsWith("https://")) throw new Error(`The network is off in tests: ${url}`);
    return real(input, init);
  };
}

export function cookieHeader(response: Response, previous = ""): string {
  const jar = new Map<string, string>();
  for (const part of previous.split(";").map((item) => item.trim()).filter(Boolean)) jar.set(part.slice(0, part.indexOf("=")), part.slice(part.indexOf("=") + 1));
  for (const line of response.headers.getSetCookie()) {
    const [pair, ...attributes] = line.split(";");
    const name = pair!.slice(0, pair!.indexOf("="));
    const value = pair!.slice(pair!.indexOf("=") + 1);
    const removed = attributes.some((attribute) => /max-age=0/i.test(attribute.trim())) || value === "";
    if (removed) jar.delete(name);
    else jar.set(name, value);
  }
  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

export type GoogleSignIn = { location: string; cookie: string; session: string; authorizeUrl: URL };

type Handler = (request: Request) => Promise<Response>;

export function sessionCookieOf(cookie: string): string {
  return cookie
    .split("; ")
    .filter((part) => /^(__Secure-)?openmapseo\.session_token=/.test(part))
    .join("; ");
}

export function googleSignIn(handler: Handler, setProfile: (profile: GoogleProfile) => void) {
  return async (who: GoogleProfile, extraCookie = ""): Promise<GoogleSignIn> => {
    setProfile(who);
    const start = await handler(
      new Request(`${TEST_BASE}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: TEST_BASE, cookie: extraCookie },
        body: JSON.stringify({ provider: "google", callbackURL: "/signed-in", newUserCallbackURL: "/signed-in", errorCallbackURL: "/login" }),
      }),
    );
    if (start.status !== 200) throw new Error(`sign-in/social answered ${start.status}: ${await start.text()}`);
    const authorizeUrl = new URL(((await start.json()) as { url: string }).url);
    const cookie = cookieHeader(start, extraCookie);
    const callback = await handler(new Request(`${TEST_BASE}/api/auth/callback/google?code=fake-code&state=${authorizeUrl.searchParams.get("state")}`, { headers: { cookie } }));
    if (callback.status !== 302) throw new Error(`callback answered ${callback.status}: ${await callback.text()}`);
    const after = cookieHeader(callback, cookie);
    return { location: callback.headers.get("location") ?? "", cookie: after, session: sessionCookieOf(after), authorizeUrl };
  };
}

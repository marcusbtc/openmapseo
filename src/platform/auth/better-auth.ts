import { oauthProvider } from "@better-auth/oauth-provider";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";

import type { PrismaClient } from "@/generated/prisma/client";

import { AGENT_SCOPES, AGENT_TOKEN_PREFIXES, AGENT_TOKEN_SECONDS, type AgentRules } from "@/features/mcp-auth/agent-rules";

import { AUTH_COOKIE_PREFIX } from "./session-cookie";

export const AUTH_BASE_PATH = "/api/auth";
export const GOOGLE_PROVIDER = "google";
export const SIGN_IN_PAGE = "/oauth/sign-in";
export const CONSENT_PAGE = "/oauth/consent";

const SESSION_SECONDS = 60 * 60 * 24 * 30;
const SESSION_REFRESH_SECONDS = 60 * 60 * 24;
const PORTABLE_ADAPTER_PROVIDER = "sqlite";
const EMAIL_LINK_METHOD = "magic-link";
const EMAIL_LINK_SECONDS = 10 * 60;

export type NewPerson = { email: string; name: string };
export type Placement = { accountId: string; role: string };

export type Provisioning = {
  refusal(person: NewPerson, cookieHeader: string | null): Promise<string | null>;
  place(person: NewPerson, cookieHeader: string | null): Promise<Placement>;
  welcome(user: { id: string; email: string; accountId: string }): Promise<void>;
};

export type EmailLink = {
  send(request: { email: string; token: string; locale: string | null; headers: Headers | null }): Promise<void>;
};

export type AuthSetup = {
  prisma: PrismaClient;
  secret: string;
  baseURL?: string;
  trustedOrigins: string[];
  secureCookies: boolean;
  google: { clientId: string; clientSecret: string };
  provisioning: Provisioning;
  emailLink: EmailLink;
  agents: AgentRules;
};

export const SIGN_IN_ERRORS = {
  unverified: "google_unverified",
  closed: "signup_closed",
  inviteMismatch: "invite_mismatch",
  notGoogle: "provider_not_allowed",
} as const;

type HookContext = { request?: Request; headers?: Headers } | null | undefined;

function headersOf(context: unknown): Headers | null {
  const ctx = context as HookContext;
  return ctx?.request?.headers ?? ctx?.headers ?? null;
}

function cookieHeaderOf(context: unknown): string | null {
  return headersOf(context)?.get("cookie") ?? null;
}

export function displayName(name: unknown, email: string): string {
  const raw = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
  return (raw.length >= 2 ? raw : email.split("@")[0] ?? email).slice(0, 80);
}

export function createAuth(setup: AuthSetup) {
  const { provisioning, emailLink, agents } = setup;
  return betterAuth({
    appName: "Open Map SEO",
    baseURL: setup.baseURL,
    basePath: AUTH_BASE_PATH,
    secret: setup.secret,
    trustedOrigins: setup.trustedOrigins,
    database: prismaAdapter(setup.prisma, { provider: PORTABLE_ADAPTER_PROVIDER }),
    emailAndPassword: { enabled: false },
    socialProviders: {
      google: {
        clientId: setup.google.clientId,
        clientSecret: setup.google.clientSecret,
        prompt: "select_account",
        disableIdTokenSignIn: true,
        mapProfileToUser: (profile) => ({ name: displayName(profile.name, String(profile.email ?? "")) }),
      },
    },
    user: {
      fields: { emailVerified: "emailConfirmed", image: "profilePhoto" },
      additionalFields: {
        accountId: { type: "string", required: false, input: false },
        role: { type: "string", required: false, input: false },
      },
      validateUserInfo: async ({ user, source }, context) => {
        const byEmailLink = source.method === EMAIL_LINK_METHOD;
        if (!byEmailLink && source.oauth?.providerId !== GOOGLE_PROVIDER) return { error: SIGN_IN_ERRORS.notGoogle };
        if (user.emailVerified !== true) return { error: SIGN_IN_ERRORS.unverified };
        if (source.action !== "create-user") return;
        const email = String(user.email ?? "").toLowerCase();
        const refusal = await provisioning.refusal({ email, name: displayName(user.name, email) }, byEmailLink ? null : cookieHeaderOf(context));
        return refusal ? { error: refusal } : undefined;
      },
    },
    session: { modelName: "authSession", expiresIn: SESSION_SECONDS, updateAge: SESSION_REFRESH_SECONDS },
    account: {
      modelName: "authAccount",
      fields: { accountId: "providerAccountId" },
      accountLinking: { enabled: true, trustedProviders: [GOOGLE_PROVIDER], requireLocalEmailVerified: false },
    },
    verification: { modelName: "authVerification" },
    onAPIError: { errorURL: CONSENT_PAGE },
    advanced: {
      cookiePrefix: AUTH_COOKIE_PREFIX,
      useSecureCookies: setup.secureCookies,
      defaultCookieAttributes: { sameSite: "lax", httpOnly: true },
      database: { generateId: false },
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip", "x-real-ip", "x-forwarded-for"] },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user, context) => {
            const email = String(user.email).toLowerCase();
            const name = displayName(user.name, email);
            const placement = await provisioning.place({ email, name }, cookieHeaderOf(context));
            return { data: { ...user, name, ...placement } };
          },
          after: async (user) => {
            const accountId = (user as { accountId?: unknown }).accountId;
            if (typeof accountId === "string") await provisioning.welcome({ id: user.id, email: user.email, accountId });
          },
        },
      },
    },
    plugins: [
      magicLink({
        expiresIn: EMAIL_LINK_SECONDS,
        storeToken: "hashed",
        sendMagicLink: ({ email, token, metadata }, context) =>
          emailLink.send({ email: email.toLowerCase(), token, locale: typeof metadata?.locale === "string" ? metadata.locale : null, headers: headersOf(context) }),
      }),
      oauthProvider({
        loginPage: SIGN_IN_PAGE,
        consentPage: CONSENT_PAGE,
        scopes: [...AGENT_SCOPES],
        grantTypes: ["authorization_code", "refresh_token"],
        disableJwtPlugin: true,
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: "infer",
        clientRegistrationDefaultScopes: [...AGENT_SCOPES],
        resources: agents.resources.map((identifier) => ({ identifier, name: "Open Map SEO" })),
        clientRegistrationDefaultResources: agents.resources,
        validateRedirectUri: (uri, registered) => agents.redirectAllowed(registered, uri),
        prefix: { opaqueAccessToken: AGENT_TOKEN_PREFIXES.access, refreshToken: AGENT_TOKEN_PREFIXES.refresh },
        storeTokens: { hash: (token) => agents.hashToken(token) },
        accessTokenExpiresIn: AGENT_TOKEN_SECONDS.access,
        refreshTokenExpiresIn: AGENT_TOKEN_SECONDS.refresh,
        codeExpiresIn: AGENT_TOKEN_SECONDS.code,
        rateLimit: { token: false, authorize: false, introspect: false, revoke: false, register: false, rotateClientKeys: false, userinfo: false },
        schema: {
          oauthClient: { modelName: "authOAuthClient" },
          oauthResource: { modelName: "authOAuthResource" },
          oauthClientResource: { modelName: "authOAuthClientResource" },
          oauthRefreshToken: { modelName: "authOAuthRefreshToken" },
          oauthAccessToken: { modelName: "authOAuthAccessToken" },
          oauthConsent: { modelName: "authOAuthConsent" },
          oauthClientAssertion: { modelName: "authOAuthClientAssertion" },
        },
      }),
      nextCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

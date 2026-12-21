import "server-only";

import { createHmac } from "node:crypto";

import { createEmailLink } from "@/features/access/email-link";
import { readGoogleSignInEnv } from "@/features/access/google-sign-in";
import { createProvisioning } from "@/features/access/provisioning";
import { agentRules } from "@/features/mcp-auth/agent-rules";
import { systemSecret } from "@/platform/crypto/secret";
import { db } from "@/platform/db/db";

import { createAuth, type Auth } from "./better-auth";
import { configuredBaseUrl, secureCookies } from "./secure-cookies";

const LOCAL_BASE = "http://localhost:3000";

let instance: Auth | null = null;

export function authSecret(): string {
  const configured = process.env.BETTER_AUTH_SECRET?.trim();
  if (configured && configured.length >= 32) return configured;
  return createHmac("sha256", systemSecret()).update("better-auth").digest("hex");
}

export function authServer(): Auth {
  if (instance) return instance;
  const base = configuredBaseUrl();
  const provisioning = createProvisioning(db);
  instance = createAuth({
    prisma: db,
    secret: authSecret(),
    baseURL: base,
    trustedOrigins: base ? [new URL(base).origin] : [],
    secureCookies: secureCookies(base),
    google: readGoogleSignInEnv() ?? { clientId: "", clientSecret: "" },
    provisioning,
    emailLink: createEmailLink(db, provisioning),
    agents: agentRules(base ?? LOCAL_BASE),
  });
  return instance;
}

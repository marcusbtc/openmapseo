import "server-only";

import { createEmailCode } from "@/platform/auth/email-code";
import { readGoogleSignInEnv } from "@/platform/auth/google-sign-in";
import { createProvisioning } from "@/platform/auth/provisioning";
import { agentRules } from "@/platform/auth/agents/agent-rules";
import { db } from "@/platform/db/db";

import { createAuth, type Auth } from "./better-auth";
import { authSecret } from "./secret";
import { configuredBaseUrl, secureCookies } from "./secure-cookies";

const LOCAL_BASE = "http://localhost:3000";

let instance: Auth | null = null;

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
    emailCode: createEmailCode(db, provisioning),
    agents: agentRules(base ?? LOCAL_BASE),
  });
  return instance;
}

import "server-only";

import { createHmac } from "node:crypto";

import { systemSecret } from "@/platform/crypto/secret";

const MIN_LENGTH = 32;

const configuredSecret = () => process.env.BETTER_AUTH_SECRET?.trim() ?? "";

export function warnIfAuthSecretIgnored(): void {
  const { length } = configuredSecret();
  if (length === 0 || length >= MIN_LENGTH) return;
  console.warn(
    `[setup] BETTER_AUTH_SECRET has fewer than ${MIN_LENGTH} characters, so the app signs the sessions with a secret that it derives from APP_SECRET instead. To use your own, set ${MIN_LENGTH} or more random characters, for example from openssl rand -base64 32, and restart. Everyone then signs in again. To keep the sessions as they are, leave it empty.`,
  );
}

export function authSecret(): string {
  const configured = configuredSecret();
  if (configured.length >= MIN_LENGTH) return configured;
  return createHmac("sha256", systemSecret()).update("better-auth").digest("hex");
}

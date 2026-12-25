import "server-only";

import { configuredBaseUrl } from "@/platform/auth/secure-cookies";
import { publicUrl } from "@/platform/config";

import { trimBase } from "@/platform/auth/agents/metadata";

export async function oauthBase(request?: Request): Promise<string> {
  return trimBase(configuredBaseUrl() ?? (await publicUrl(request)));
}

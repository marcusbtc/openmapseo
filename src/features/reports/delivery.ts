import "server-only";

import { activeProvider } from "@/platform/config";

import { emailsDeAdmin } from "./bug";

export type BugDelivery = { estado: "pronta"; para: string[] } | { estado: "semEmail" | "semDestino" };

export async function bugDelivery(): Promise<BugDelivery> {
  const para = emailsDeAdmin(process.env.OPENMAPSEO_ADMINS);
  if (para.length === 0) return { estado: "semDestino" };
  const email = await activeProvider("email").catch(() => null);
  if (!email?.values.apiKey) return { estado: "semEmail" };
  return { estado: "pronta", para };
}

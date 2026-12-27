import "server-only";

import { isBillingOn } from "@/platform/credits/mode";
import { db } from "@/platform/db/db";
import { HOSTED_SERVICES, hostedState, usesHosted, type HostedService } from "@/platform/hosted/state";

export function spendsCredits(service?: HostedService): boolean {
  return isBillingOn() || (service ? [service] : HOSTED_SERVICES).some(usesHosted);
}

export async function readBalance(accountId: string, store: Pick<typeof db, "creditBalance"> = db): Promise<number> {
  const hosted = hostedState();
  if (!isBillingOn() && hosted.link !== "off") return hosted.balance;
  return (await store.creditBalance.findUnique({ where: { accountId }, select: { balance: true } }))?.balance ?? 0;
}

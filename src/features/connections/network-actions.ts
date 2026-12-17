"use server";

import { revalidatePath } from "next/cache";

import {
  connectNetwork,
  disconnectNetwork,
  testConnection,
  type ConnectionFields,
  type ConnectionResult,
  type ConnectionTestResult,
} from "@/features/connections/accounts";
import { accessText, requireAccountOwner } from "@/features/connections/owner-guard";

async function asOwner(run: (accountId: string) => Promise<ConnectionResult>): Promise<ConnectionResult> {
  const owner = await requireAccountOwner({ notOwner: "soDonoRedes", notManager: "soGerenteRedes" });
  if (!("accountId" in owner)) return owner;
  try {
    const result = await run(owner.accountId);
    if (result.ok) revalidatePath("/app", "layout");
    return result;
  } catch {
    return { ok: false, message: await accessText("salvarFalhou") };
  }
}

function connectionFields(form: FormData): ConnectionFields {
  return { token: form.get("token"), clientId: form.get("clientId"), clientSecret: form.get("clientSecret") };
}

export async function connectNetworkAction(form: FormData): Promise<ConnectionResult> {
  return asOwner((accountId) => connectNetwork(accountId, form.get("network"), connectionFields(form)));
}

export async function testNetworkAction(form: FormData): Promise<ConnectionTestResult> {
  const owner = await requireAccountOwner({ notOwner: "soDonoTestar", notManager: "soGerenteTestar" });
  if (!("accountId" in owner)) return owner;
  try {
    return await testConnection(form.get("network"), connectionFields(form));
  } catch {
    return { ok: false, message: await accessText("testarFalhou") };
  }
}

export async function disconnectNetworkAction(network: string): Promise<ConnectionResult> {
  return asOwner((accountId) => disconnectNetwork(accountId, network));
}

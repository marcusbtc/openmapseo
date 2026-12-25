import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";

import { connectNetworkWithOAuth } from "@/features/connections/accounts";
import { NETWORK_LABELS } from "@/platform/google-connection/network";
import { exchangeNetworkCode, isOAuthTarget, NETWORK_FOR_TARGET } from "@/platform/google-connection/oauth";
import { TranslatableError } from "@/platform/i18n/error";
import { errorText, serverTranslation } from "@/platform/i18n/server";
import { OAUTH_COOKIE, readOAuthState, redirectWithNotice, sessionOwner } from "@/features/connections/connect-route";
import { agentConnectDestination } from "@/features/mcp-auth/google-connect";

export const dynamic = "force-dynamic";

function targetLabel(target: string): string | null {
  return isOAuthTarget(target) ? NETWORK_LABELS[NETWORK_FOR_TARGET[target]] : null;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ target: string }> }) {
  const { target } = await params;
  const query = request.nextUrl.searchParams;
  const t = await serverTranslation("servidor.connect");
  const name = targetLabel(target) ?? t("plataforma");

  if (query.get("error")) {
    const cancelled = /denied|cancel/i.test(`${query.get("error")} ${query.get("error_reason") ?? ""}`);
    return redirectWithNotice({ ok: false, message: t(cancelled ? "cancelou" : "recusou", { name }) }, request);
  }

  const oauth = readOAuthState(request.cookies.get(OAUTH_COOKIE)?.value);
  const code = query.get("code");
  if (!oauth || oauth.target !== target || query.get("state") !== oauth.state || !code) {
    return redirectWithNotice({ ok: false, message: t("expirou", { name }) }, request);
  }

  const owner = await sessionOwner();
  if ("error" in owner || owner.accountId !== oauth.accountId) {
    return redirectWithNotice({ ok: false, message: t("sessaoMudou") }, request);
  }

  try {
    const network = NETWORK_FOR_TARGET[oauth.target];
    const result = await connectNetworkWithOAuth(owner.accountId, network, await exchangeNetworkCode(oauth, code));
    if (result.ok) revalidatePath("/app", "layout");
    const destination = result.ok && network === "GOOGLE_BUSINESS" ? ((await agentConnectDestination(request)) ?? "/app/connections/businesses?new=1") : undefined;
    return redirectWithNotice(result, request, destination);
  } catch (error) {
    const message = error instanceof TranslatableError ? ((await errorText(error)) ?? "") : t("falhou", { name });
    return redirectWithNotice({ ok: false, message }, request);
  }
}

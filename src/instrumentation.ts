import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { warnIfAppSecretIgnored } = await import("@/platform/crypto/secret");
    const { warnIfAuthSecretIgnored } = await import("@/platform/auth/secret");
    const { warnAboutUnusedSalesSettings } = await import("@/platform/selling/account");
    warnIfAppSecretIgnored();
    warnIfAuthSecretIgnored();
    warnAboutUnusedSalesSettings();
    const { loadHostedState } = await import("@/platform/hosted/account");
    await loadHostedState().catch(() => console.warn("[hosted] The connection to openmapseo.com could not be read at the start. The next page reads it again."));
  }
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError: logError } = await import("@/platform/observability/errors");
  await logError(error, { metodo: request.method, rota: context.routePath, tipo: context.routeType });
};

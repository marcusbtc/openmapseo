import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError: logError } = await import("@/platform/observability/errors");
  await logError(error, { metodo: request.method, rota: context.routePath, tipo: context.routeType });
};

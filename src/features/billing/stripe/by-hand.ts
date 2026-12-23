import { logError } from "@/platform/observability/errors";

export async function reportByHand(message: string, tags: Record<string, string>): Promise<void> {
  await logError(new Error(message), { metodo: "POST", rota: "/api/stripe/webhook", tipo: "billing", tags });
}

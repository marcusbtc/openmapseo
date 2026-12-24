import "server-only";

import { getTranslations } from "next-intl/server";

import type { PanelTexts } from "./engine-panel";

export async function panelTexts(cost: number, balance: number): Promise<PanelTexts> {
  const t = await getTranslations("app.motores");
  return {
    run: t("run", { n: cost }),
    confirmTitle: t("confirmTitle", { n: cost }),
    confirmText: t.raw(cost > 0 ? "confirmText" : "confirmTextFree") as string,
    confirm: t("confirm", { n: cost }),
    cancel: t("cancel"),
    running: t("running"),
    failed: t.raw(cost > 0 ? "failed" : "failedFree") as string,
    noCredits: t.raw("noCredits") as string,
    notConfigured: t("notConfigured"),
    badTarget: t("badTarget"),
    priceChanged: t("priceChanged"),
    retry: t("retry"),
    balance: t("balance", { balance }),
  };
}

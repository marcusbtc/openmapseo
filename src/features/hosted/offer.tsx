import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { HOSTED_DIALOG } from "@/features/settings/services";
import { OpenDialog } from "@/features/settings/settings-dialog";

import type { HostedView } from "./view";

export async function OrHosted({ view, own, children }: { view: HostedView | null; own: "ownData" | "ownAi"; children: ReactNode }) {
  if (!view || view.link === "unavailable") return children;
  const t = await getTranslations("app.hosted.offer");
  return (
    <>
      <div className="oml-soft hs-offer">
        <h3 className="oml-h3">{t("title")}</h3>
        <p className="oml-s">{t("body")}</p>
        <OpenDialog dialog={HOSTED_DIALOG} className="oml-btn2 oml-sm">
          {t(view.link === "on" ? "choose" : "connect")}
        </OpenDialog>
      </div>
      <h3 className="oml-h3">{t(own)}</h3>
      {children}
    </>
  );
}

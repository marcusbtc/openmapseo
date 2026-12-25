import { ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { HOSTED_DIALOG } from "@/features/settings/services";
import { OpenDialog } from "@/features/settings/settings-dialog";
import type { HostedAccount } from "@/platform/hosted/state";
import { LocalTime } from "@/ui/app/local-time";

import { HostedDialog } from "./dialog";
import type { HostedView } from "./view";

const ACTION = { off: "connect", on: "change", ended: "connectAgain" } as const;

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

async function AccountFacts({ view, account }: { view: HostedView; account: HostedAccount }) {
  const t = await getTranslations("app.hosted");
  return (
    <dl className="set-facts">
      <Fact name={t("card.account")}>
        {account.name}
        {account.email ? <span className="oml-s hs-email">{account.email}</span> : null}
      </Fact>
      {view.link === "on" ? (
        <Fact name={t("card.credits")}>
          <span className="oml-row">
            {t("card.balance", { n: view.balance })}
            <a className="oml-btn2 oml-sm" href={account.buyUrl} target="_blank" rel="noreferrer">
              {t("card.buy")} <ExternalLink size={16} strokeWidth={1.5} aria-hidden="true" />
            </a>
          </span>
        </Fact>
      ) : null}
      <Fact name={t("card.runs")}>{view.services.map((service) => t(`service.${service}.name`)).join(", ") || t("card.nothing")}</Fact>
    </dl>
  );
}

function warningOf({ link, account, balance }: HostedView): "ended" | "noPurchase" | "noCredits" | null {
  if (link === "ended") return "ended";
  if (link !== "on" || !account) return null;
  if (!account.active) return "noPurchase";
  return balance <= 0 ? "noCredits" : null;
}

export async function HostedCard({ view }: { view: HostedView }) {
  const t = await getTranslations("app.hosted");
  const { link, account } = view;
  const warning = warningOf(view);
  return (
    <section className="oml-card" aria-labelledby="hs-title" data-hosted={link}>
      <div className="oml-row oml-sp">
        <h2 id="hs-title" className="oml-h2">
          {t("title")}
        </h2>
        {link === "unavailable" ? null : (
          <OpenDialog dialog={HOSTED_DIALOG} className="oml-btn2 oml-sm" label={`${t(`card.${ACTION[link]}`)}: ${t("title")}`}>
            {t(`card.${ACTION[link]}`)}
          </OpenDialog>
        )}
      </div>
      {link === "off" || link === "unavailable" ? <p className="oml-p">{t(`card.${link}`)}</p> : null}
      {warning ? (
        <p className="oml-notice" data-tone={warning === "ended" ? "bad" : "warn"} role="status">
          {t(`card.${warning}`)}
        </p>
      ) : null}
      {account ? <AccountFacts view={view} account={account} /> : null}
      {link === "on" && !view.answered ? <p className="oml-s">{t.rich("card.down", { time: () => <LocalTime iso={new Date(view.readAt).toISOString()} /> })}</p> : null}
      {link === "unavailable" ? null : <HostedDialog view={view} />}
    </section>
  );
}

import { CalendarDays, ChartNoAxesColumn, Star, Store, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { CSSProperties, ReactNode } from "react";

import { BrandLogo, NETWORK_BRANDS } from "@/features/connections/brands";
import type { HubAccount, HubAccounts, HubState } from "@/features/connections/hub";
import { initials } from "@/features/home/model";

const UNLOCKS: ReadonlyArray<{ key: "reviews" | "posts" | "insights" | "profile"; Icon: LucideIcon }> = [
  { key: "reviews", Icon: Star },
  { key: "posts", Icon: CalendarDays },
  { key: "insights", Icon: ChartNoAxesColumn },
  { key: "profile", Icon: Store },
];

function AccountBranch({ account }: { account: HubAccount }) {
  const t = useTranslations("app.telas.connectionsPanel");
  const kinds = useTranslations("app.empresas.type");
  const used = account.businesses.filter((business) => business.inUse).map((business) => business.title);
  return (
    <li className="cn-branch" data-state={account.failed ? "broken" : "ok"}>
      <div className="cn-node">
        <div className="cn-node-head">
          <strong>{account.name}</strong>
          <span>{account.listed > 0 ? t("groupUse", { used: account.inUse, total: account.listed }) : kinds(account.type as "PERSONAL")}</span>
        </div>
        {account.businesses.length > 0 ? (
          <div className="cn-tiles" aria-hidden="true">
            {account.businesses.map((business, index) => (
              <i key={`${index}-${business.title}`} title={business.title} data-state={business.inUse ? "on" : "off"}>
                {initials(business.title)}
              </i>
            ))}
            {account.hidden > 0 ? <span>+{account.hidden}</span> : null}
          </div>
        ) : null}
        {account.failed ? <p className="cn-node-problem">{t("accountUnread")}</p> : <p className="cn-node-names">{used.length > 0 ? used.join(", ") : t("noneInUse")}</p>}
      </div>
    </li>
  );
}

function UnlockBranches() {
  const t = useTranslations("app.telas.connectionsPanel.unlock");
  return UNLOCKS.map(({ key, Icon }) => (
    <li key={key} className="cn-branch">
      <div className="cn-node cn-node-row">
        <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
        <span>
          <strong>{t(`${key}.title`)}</strong>
          <span>{t(`${key}.body`)}</span>
        </span>
      </div>
    </li>
  ));
}

export type HubTotals = { listed: number; inUse: number };

type Props = {
  state: HubState;
  status: string;
  tone: "ok" | "warn" | "bad" | "off";
  email: string | null;
  read: string;
  totals: HubTotals;
  accounts: HubAccounts;
  children: ReactNode;
};

function HubPanel({ state, email, read, totals }: Pick<Props, "state" | "email" | "read" | "totals">) {
  const t = useTranslations("app.telas.connectionsPanel");
  if (state !== "ready") {
    return (
      <>
        <h2 className="cn-title">{t(`${state}Title`)}</h2>
        <p className="cn-text">{t(`${state}Body`)}</p>
        {email ? <p className="cn-quiet">{email}</p> : null}
      </>
    );
  }
  return (
    <>
      <h2 className="cn-count">
        <strong>{totals.inUse}</strong> {t("inUse", { total: totals.listed })}
      </h2>
      <span className="cn-bar" aria-hidden="true">
        <i style={{ "--share": totals.inUse / totals.listed } as CSSProperties} />
      </span>
      <p className="cn-text">{email ?? t("emailUnknown")}</p>
      <p className="cn-quiet">{read}</p>
    </>
  );
}

export function GoogleHub({ state, status, tone, email, read, totals, accounts, children }: Props) {
  const t = useTranslations("app.telas.connectionsPanel");
  const linked = accounts.shown.length > 0;
  return (
    <section className="oml-hero oml-hero-wide cn-hero" data-state={state} aria-label={t("hubLabel")}>
      <div className="oml-hero-panel cn-panel">
        <p className="cn-status" data-tone={tone}>
          {status}
        </p>
        <HubPanel state={state} email={email} read={read} totals={totals} />
        <div className="cn-end">{children}</div>
      </div>
      <div className="cn-stage">
        <span className="cn-hub">
          <BrandLogo brand={NETWORK_BRANDS.GOOGLE_BUSINESS} size={30} />
        </span>
        <ul className="cn-branches" aria-label={t(linked ? "accountsLabel" : "unlockLabel")}>
          {linked ? accounts.shown.map((account) => <AccountBranch key={account.id} account={account} />) : <UnlockBranches />}
          {accounts.hidden > 0 ? (
            <li className="cn-branch">
              <p className="cn-node cn-node-names">{t("moreAccounts", { n: accounts.hidden })}</p>
            </li>
          ) : null}
        </ul>
      </div>
    </section>
  );
}

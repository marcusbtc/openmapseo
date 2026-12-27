import { getTranslations } from "next-intl/server";

import { CopyButton } from "@/features/account-api/copy-button";
import { CREDITS_PATH } from "@/features/credit-history/screen";
import { readBalance } from "@/features/gbp/balance";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

const EXAMPLE_CREDITS = 500;

export function addCreditsCommand(email: string, today: Date): string {
  const reason = `top-up-${today.toISOString().slice(0, 10)}`;
  return `npm run credits:adjust -- --email "${email}" --credits ${EXAMPLE_CREDITS} --reason ${reason}`;
}

function Command({ title, command, copy }: { title: string; command: string; copy: string }) {
  return (
    <div className="oml-col">
      <h3 className="oml-h3">{title}</h3>
      <code className="oml-in oml-code">{command}</code>
      <div className="oml-row">
        <CopyButton text={command} label={copy} />
      </div>
    </div>
  );
}

async function AddCredits({ email }: { email: string }) {
  const t = await getTranslations("app.ownCredits");
  const command = addCreditsCommand(email, new Date());
  return (
    <>
      <section className="oml-card" aria-labelledby="own-credits-add">
        <h2 id="own-credits-add" className="oml-h2">
          {t("addTitle")}
        </h2>
        <p className="oml-p">{t("add")}</p>
        <Command title={t("withoutDocker")} command={command} copy={t("copy")} />
        <Command title={t("withDocker")} command={`docker compose exec sistema ${command}`} copy={t("copy")} />
        <p className="oml-s">{t("once")}</p>
      </section>
      <section className="oml-card" aria-labelledby="own-credits-free">
        <h2 id="own-credits-free" className="oml-h2">
          {t("freeTitle")}
        </h2>
        <p className="oml-p">{t("free")}</p>
      </section>
    </>
  );
}

export async function OwnCredits({ accountId, email, admin, history }: { accountId: string; email: string; admin: boolean; history: boolean }) {
  const [t, credits, balance] = await Promise.all([getTranslations("app.ownCredits"), getTranslations("app.credits"), readBalance(accountId)]);
  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <section className="oml-card" aria-label={credits("balance")}>
        <p className="oml-num" data-own-balance={balance}>
          {t("balance", { n: balance })}
        </p>
        {admin ? null : <p className="oml-p">{t("ask")}</p>}
        {history ? (
          <div className="oml-row">
            <Link className="oml-btn2" href={CREDITS_PATH}>
              {credits("historyLink")}
            </Link>
          </div>
        ) : null}
      </section>
      {admin ? <AddCredits email={email} /> : null}
    </div>
  );
}

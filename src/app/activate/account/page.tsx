import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { DeleteAccountForm, ProfileForm } from "@/features/account/forms";
import { hasCancellablePlan } from "@/features/billing/stripe/cancel-plans";
import { PaywallFrame } from "@/features/paywall/frame";
import { frameTexts } from "@/features/paywall/frame-texts";
import { PAYWALL_PATH } from "@/features/paywall/rule";
import { accountLocked } from "@/features/paywall/store";
import { can, readRole } from "@/features/team/roles";
import { signedInUser } from "@/platform/auth/session";
import { db } from "@/platform/db/db";

export default async function ActivateAccountPage() {
  const user = await signedInUser();
  if (!user) redirect("/login");
  if (!(await accountLocked(user.accountId))) redirect("/app/account");
  const [row, t, account, frame, plan] = await Promise.all([
    db.user.findUnique({ where: { id: user.id }, select: { name: true, lastName: true, email: true, role: true } }),
    getTranslations("paywall"),
    getTranslations("app.telas.account"),
    frameTexts(),
    hasCancellablePlan(db, user.accountId),
  ]);
  if (!row) redirect("/login");
  return (
    <PaywallFrame texts={frame}>
      <div className="oml-col pw-head">
        <h1 className="oml-h1 pw-title">{t("accountTitle")}</h1>
        <p className="oml-p pw-lede">{t("accountLede")}</p>
        <div className="oml-row">
          <Link className="oml-btn2" href={PAYWALL_PATH}>
            {t("backToPacks")}
          </Link>
        </div>
      </div>
      <div className="oml-col oml-settings pw-account">
        <section className="oml-card">
          <ProfileForm nome={[row.name, row.lastName].filter(Boolean).join(" ")} email={row.email} />
        </section>
        <details className="oml-fold oml-fold-box">
          <summary>{account("delete")}</summary>
          <DeleteAccountForm dono={can(readRole(row.role), "gerirEquipe")} plan={plan} />
        </details>
      </div>
    </PaywallFrame>
  );
}

import Link from "@/ui/app/link";

import { PURCHASE_PATH } from "@/features/billing/purchase";
import { WhenBilling } from "@/features/billing/when-billing";
import type { Translate } from "@/features/health/types";

export function CreditsFold({ t, balance }: { t: Translate; balance: number }) {
  return (
    <WhenBilling>
      <details className="profile-fold">
        <summary>{t("creditsTitle")}</summary>
        <div className="profile-fold-body profile-credits" id="credits" data-profile="credits">
          <p className="oml-s">
            {t("balance", { n: balance })} · {t("creditsNote")}
          </p>
          <Link className="oml-btn2 oml-sm" href={PURCHASE_PATH}>
            {t("creditsBuy")}
          </Link>
        </div>
      </details>
    </WhenBilling>
  );
}

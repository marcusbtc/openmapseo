import type { ReactNode } from "react";

import type { Card } from "@/features/gbp/card";
import { dateTime } from "@/features/health/dates";
import type { Translate } from "@/features/health/types";
import Link from "@/ui/app/link";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="oml-li profile-li">
      <span className="profile-label">{label}</span>
      <span className="profile-value oml-mono">{children}</span>
    </div>
  );
}

export function Identifiers({ card, t, locale }: { card: Card; t: Translate; locale: string }) {
  return (
    <details className="profile-fold" data-profile="ids">
      <summary>{t("idsTitle")}</summary>
      <div className="profile-fold-body">
        {card.placeId ? <Row label={t("rowPlaceId")}>{card.placeId}</Row> : null}
        {card.cid ? <Row label={t("rowCid")}>{card.cid}</Row> : null}
        <Row label={t("rowConnectedAt")}>{dateTime(card.connectedAt, locale)}</Row>
      </div>
    </details>
  );
}

export function NoProfile({ t, manage = false }: { t: Translate; manage?: boolean }) {
  return (
    <section className="oml-empty" data-profile="no-profile">
      <p className="oml-p">{t("noProfile")}</p>
      {manage ? (
        <Link className="oml-btn2" href="/app/connections/businesses">
          {t("manageBusinesses")}
        </Link>
      ) : null}
    </section>
  );
}

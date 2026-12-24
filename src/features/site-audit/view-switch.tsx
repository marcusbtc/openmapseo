import Link from "@/ui/app/link";

import type { AuditView } from "./analyze";
import type { LatestAudit } from "./run";
import type { AuditTranslator } from "./words";

const VIEWS: readonly AuditView[] = ["local", "shop"];

export function ViewSwitch({ view, latest, t }: { view: AuditView; latest: LatestAudit; t: AuditTranslator }) {
  const score = { local: latest.result.score, shop: latest.result.shop?.score };
  return (
    <nav className="oml-seg site-views" aria-label={t("viewLabel")}>
      {VIEWS.map((option) => (
        <Link key={option} href={`/app/site-audit?view=${option}`} aria-current={option === view ? "page" : undefined}>
          {t(`view.${option}`)}
          {score[option] === undefined ? null : <strong>{score[option]}</strong>}
        </Link>
      ))}
    </nav>
  );
}

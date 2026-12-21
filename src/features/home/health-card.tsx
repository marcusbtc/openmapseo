import Link from "next/link";

import type { Translate } from "@/features/health/types";
import { Ring } from "@/features/home/charts";
import type { AggregatedHealth } from "@/features/home/model";

export function HealthCard({ t, health, itemName }: { t: Translate; health: AggregatedHealth | null; itemName: (id: string) => string }) {
  return (
    <section className="oml-card in-health" aria-labelledby="in-saude-h">
      <div className="oml-row oml-sp">
        <h2 id="in-saude-h" className="in-health-title">
          {t("healthTitle")}
        </h2>
        <span className="in-health-of">{health && health.lidos > 1 ? t("healthAvg", { n: health.lidos }) : t("healthOutOf")}</span>
      </div>
      <div className="in-ring-line">
        <div className="in-ring">
          <Ring valor={health?.nota ?? null} />
          <span className="in-ring-num">{health ? health.nota : "–"}</span>
        </div>
        <p className="in-health-text">
          {health
            ? [
                t("healthText", { ready: health.prontos, total: health.total }),
                health.worstItems.length === 2
                  ? t("healthHeldTwo", { a: itemName(health.worstItems[0]), b: itemName(health.worstItems[1]) })
                  : health.worstItems.length === 1
                    ? t("healthHeldOne", { a: itemName(health.worstItems[0]) })
                    : t("healthAllGood"),
              ].join(" ")
            : t("healthEmpty")}
        </p>
      </div>
      {health ? (
        <div className="oml-col in-groups">
          {health.groups.map((g) => (
            <div key={g.grupo} className="in-group">
              <div className="oml-row oml-sp">
                <span>{t(`group.${g.grupo}`)}</span>
                <span className="in-group-num">{g.nota}</span>
              </div>
              <span className="in-rail">
                <i style={{ width: `${g.nota}%` }} data-weak={g.nota < 70 ? "" : undefined} />
              </span>
            </div>
          ))}
        </div>
      ) : (
        <Link className="oml-btn2 oml-sm in-health-action" href="/app/health">
          {t("actRead")}
        </Link>
      )}
    </section>
  );
}

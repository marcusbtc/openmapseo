import { ArrowRight, ArrowUpRight } from "lucide-react";

import Link from "@/ui/app/link";
import { STATE_ATTR } from "@/ui/state/state";

import { FIX_PLACE, fixId, ITEM_ATTR } from "./fixes";
import type { HealthItem, IdItem } from "./health";
import { ItemIcon } from "./item-icon";
import type { Translate } from "./types";

function FixButton({ id, title, main, t }: { id: IdItem; title: string; main: boolean; t: Translate }) {
  const place = FIX_PLACE[id];
  const className = main ? "oml-btn" : "oml-btn2";
  if (place.kind === "google") {
    const label = t("openGoogle");
    return (
      <a className={className} href={place.href} target="_blank" rel="noopener noreferrer" aria-label={`${label}: ${title}`}>
        {label}
        <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" />
      </a>
    );
  }
  const label = t(place.labelKey);
  return (
    <Link className={className} href={place.href} aria-label={`${label}: ${title}`}>
      {label}
      <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
    </Link>
  );
}

export function FixList({ fixes, actions, t, ts }: { fixes: readonly HealthItem[]; actions: boolean; t: Translate; ts: Translate }) {
  return (
    <ol className="health-fix-list" data-health="act">
      {fixes.map((item, index) => {
        const title = t(`fix.${item.detalhe.chave}`);
        return (
          <li key={item.id} id={fixId(item.id)} className="health-fix" data-state={STATE_ATTR[item.estado]} data-item={ITEM_ATTR[item.id]}>
            <span className="health-fix-icon">
              <ItemIcon id={item.id} size={18} />
            </span>
            <span className="health-fix-text">
              <strong>{title}</strong>
              <span className="health-fix-found">
                <b>{ts(item.estado === "falta" ? "missing" : "partial")}</b> · {t(`detail.${item.detalhe.chave}`, item.detalhe.valores)}
              </span>
            </span>
            <span className="health-fix-why">{t(`why.${item.id}`)}</span>
            <span className="health-gain">+{t("points", { n: item.pointsLost })}</span>
            {actions ? <FixButton id={item.id} title={title} main={index === 0} t={t} /> : null}
          </li>
        );
      })}
    </ol>
  );
}

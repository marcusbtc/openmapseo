import { Check, CircleHelp, Minus, X } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import type { Translate } from "@/features/health/types";
import { STATE_ATTR, sum, type Count, type VisualState } from "@/ui/state/state";

const ICON: Record<VisualState, ComponentType<{ size?: number; strokeWidth?: number; "aria-hidden"?: boolean | "true" | "false" }>> = {
  ok: Check,
  parcial: Minus,
  falta: X,
  desconhecido: CircleHelp,
};

const KEY: Record<VisualState, string> = { ok: "ok", parcial: "partial", falta: "missing", desconhecido: "unknown" };

const ORDER: VisualState[] = ["falta", "parcial", "desconhecido", "ok"];

export function StateIcon({ estado, tamanho = 16 }: { estado: VisualState; tamanho?: number }) {
  const Icon = ICON[estado];
  return (
    <span className="state-icon" data-state={STATE_ATTR[estado]} aria-hidden="true">
      <Icon size={tamanho} strokeWidth={2.5} aria-hidden="true" />
    </span>
  );
}

export function Summary({ count, ts }: { count: Count; ts: Translate }) {
  const total = sum(count);
  if (total === 0) return null;
  const presentItems = ORDER.filter((e) => count[e] > 0);
  const aria = ts("summaryAria", { ok: count.ok, partial: count.parcial, missing: count.falta, unknown: count.desconhecido });
  return (
    <div className="state-summary" data-state-summary="summary">
      <ul className="state-counts">
        {presentItems.map((e) => (
          <li key={e} data-state={STATE_ATTR[e]}>
            <StateIcon estado={e} tamanho={14} />
            <strong>{count[e]}</strong>
            <span>{ts(KEY[e])}</span>
          </li>
        ))}
      </ul>
      <div className="state-bar" role="img" aria-label={aria}>
        {presentItems.map((e) => (
          <i key={e} data-state={STATE_ATTR[e]} style={{ flexGrow: count[e] }} />
        ))}
      </div>
    </div>
  );
}

export function Row({
  estado,
  rotulo,
  detalhe,
  extra,
  ts,
  atributos,
}: {
  estado: VisualState;
  rotulo: ReactNode;
  detalhe?: ReactNode;
  extra?: ReactNode;
  ts: Translate;
  atributos?: Record<string, string>;
}) {
  return (
    <li className="state-line" data-state={STATE_ATTR[estado]} {...atributos}>
      <StateIcon estado={estado} />
      <span className="state-label">
        {rotulo}
        <span className="state-word">{ts(KEY[estado])}</span>
      </span>
      {detalhe ? <span className="state-detail">{detalhe}</span> : null}
      {extra ? <span className="state-extra">{extra}</span> : null}
    </li>
  );
}

export function More({ resumo, children }: { resumo: ReactNode; children: ReactNode }) {
  return (
    <details className="state-more">
      <summary>{resumo}</summary>
      {children}
    </details>
  );
}

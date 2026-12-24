import type { CSSProperties, ReactNode } from "react";

import type { Mark } from "./visibility";

const LAST_GOOD_PLACE = 3;

export function Dot({ mark, position = null }: { mark: Mark; position?: number | null }) {
  const late = mark === "named" && position !== null && position > LAST_GOOD_PLACE;
  return (
    <span className="ai-dot" data-mark={mark} data-late={late ? "true" : undefined} aria-hidden="true">
      {mark === "named" ? (position ?? "✓") : null}
    </span>
  );
}

export function BoardLines({ columns, corner, head, children }: { columns: number; corner: string; head: ReactNode; children: ReactNode }) {
  return (
    <div className="ai-lines" style={{ "--engines": columns } as CSSProperties}>
      <div className="ai-line ai-line-head" aria-hidden="true">
        <span className="ai-corner">{corner}</span>
        {head}
      </div>
      <ol>{children}</ol>
    </div>
  );
}

export function BoardLine({ search, note, children }: { search: string; note?: string; children: ReactNode }) {
  return (
    <li className="ai-line">
      <span className="ai-question">
        <strong>{search}</strong>
        {note ? <span>{note}</span> : null}
      </span>
      {children}
    </li>
  );
}

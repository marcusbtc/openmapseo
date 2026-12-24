import type { ReactNode } from "react";

export type Fact = { label: string; value: ReactNode; note: ReactNode; tone?: "bad"; words?: boolean };

export function AlertFacts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="oml-card al-facts">
      {facts.map((fact) => (
        <div key={fact.label}>
          <dt className="oml-s">{fact.label}</dt>
          <dd className={fact.words ? "oml-h2 al-fact-words" : "oml-num oml-num-s"}>{fact.value}</dd>
          <dd className={fact.tone === "bad" ? "oml-s oml-bad" : "oml-s"}>{fact.note}</dd>
        </div>
      ))}
    </dl>
  );
}

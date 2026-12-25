import type { Level } from "@/features/pre-analysis/types";
import type { PreAnalysisView } from "@/features/pre-analysis/view";

const LEVELS = ["weak", "fair", "good"] as const;
const RADIUS = 46;
const AROUND = 2 * Math.PI * RADIUS;
const TONES = { weak: "bad", fair: "warn", good: "ok" } as const satisfies Record<Level, string>;

export function levelTone(level: Level): (typeof TONES)[Level] {
  return TONES[level];
}

export function ScoreBlock({ score, label, clientView }: { score: PreAnalysisView["score"]; label: string; clientView: boolean }) {
  return (
    <div className="cx-pre-score" data-level={score.level}>
      <div className="cx-pre-score-ring" aria-hidden="true">
        <svg viewBox="0 0 104 104">
          <circle className="cx-pre-score-rail" cx="52" cy="52" r={RADIUS} />
          {score.value > 0 ? (
            <circle
              className="cx-pre-score-fill"
              cx="52"
              cy="52"
              r={RADIUS}
              strokeDasharray={`${((score.value / 100) * AROUND).toFixed(1)} ${AROUND.toFixed(1)}`}
              transform="rotate(-90 52 52)"
            />
          ) : null}
        </svg>
        <span className="cx-pre-score-number">{score.value}</span>
      </div>
      <div className="cx-pre-score-words">
        <span className="oml-s">{label}</span>
        <span className="cx-pre-score-text">{score.text}</span>
        {clientView ? null : (
          <>
            <span className="cx-pre-score-split" aria-hidden="true">
              {LEVELS.map((level) => (score.levels[level] > 0 ? <i key={level} data-level={level} style={{ flexGrow: score.levels[level] }} /> : null))}
            </span>
            <span className="oml-s">{score.counts}</span>
          </>
        )}
      </div>
    </div>
  );
}

export function FactStrip({ facts }: { facts: PreAnalysisView["facts"] }) {
  return (
    <dl className="cx-pre-facts">
      {facts.map((fact) => (
        <div key={fact.id} className="cx-pre-fact">
          <dt className="oml-s">{fact.label}</dt>
          <dd className="cx-pre-fact-value" data-level={fact.level ?? undefined}>
            {fact.value}
          </dd>
          {fact.note ? <dd className="oml-s">{fact.note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

export function LevelItems({ title, level, items }: { title: string; level: Level; items: PreAnalysisView["checklist"] }) {
  if (items.length === 0) return null;
  return (
    <div className="cx-pre-level" data-level={level}>
      <h4 className="cx-pre-level-title">{title}</h4>
      <ul className="cx-pre-items">
        {items.map((item) => (
          <li key={item.label} className="cx-pre-item">
            <strong className="cx-pre-item-name">{item.label}</strong>
            <div className="cx-pre-item-text">
              <span>{item.detail}</span>
              <span className="oml-s">{item.why}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function GoodItems({ title, items }: { title: string; items: PreAnalysisView["checklist"] }) {
  if (items.length === 0) return null;
  return (
    <details className="oml-fold oml-fold-line">
      <summary>{title}</summary>
      <ul className="cx-pre-items">
        {items.map((item) => (
          <li key={item.label} className="cx-pre-item">
            <strong className="cx-pre-item-name">{item.label}</strong>
            <span className="cx-pre-item-text">{item.detail}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

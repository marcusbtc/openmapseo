import type { Vista } from "@/features/pre-analysis/view";

const LEVELS = ["weak", "fair", "good"] as const;
const RADIUS = 46;
const AROUND = 2 * Math.PI * RADIUS;

export function ScoreBlock({ score, label }: { score: Vista["score"]; label: string }) {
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
        <span className="oml-s">{score.counts}</span>
      </div>
    </div>
  );
}

export function ScaleItem({ item, outside }: { item: Vista["checklist"][number]; outside: string }) {
  return (
    <li className="oml-li oml-compact cx-pre-analysis-row" data-state={item.estado} data-level={item.level} data-outside={item.noPdf ? "yes" : "no"}>
      <div className="cx-pre-analysis-item">
        <strong>{item.rotulo}</strong>
        <span>{item.detalhe}</span>
        <span className="oml-s">{item.why}</span>
      </div>
      {item.noPdf ? <span className="oml-tag">{outside}</span> : null}
      <div className="cx-pre-scale">
        <span className="cx-pre-scale-text">{item.levelText}</span>
        <span className="cx-pre-scale-bar" aria-hidden="true">
          {LEVELS.map((level, index) => (
            <i key={level} data-on={index <= LEVELS.indexOf(item.level) ? "true" : undefined} />
          ))}
        </span>
      </div>
    </li>
  );
}

"use client";

import { useTranslations } from "next-intl";

import { BoardLine, BoardLines, Dot } from "./board-lines";
import type { MotorIa } from "./read";

export function BoardPreview({ business, searches, engines }: { business: string; searches: string[]; engines: MotorIa[] }) {
  const t = useTranslations("app.aiOverview");
  return (
    <section className="oml-hero oml-hero-solo ai-preview" aria-labelledby="ai-preview">
      <div className="ai-title">
        <h2 id="ai-preview">{t("previewTitle")}</h2>
        <p>{t("previewText", { name: business })}</p>
      </div>
      {searches.length ? (
        <BoardLines
          columns={engines.length}
          corner={t("questions")}
          head={engines.map((engine) => (
            <span key={engine} className="ai-engine">
              <strong>{t(`enginesShort.${engine}`)}</strong>
            </span>
          ))}
        >
          {searches.map((search) => (
            <BoardLine key={search} search={search}>
              {engines.map((engine) => (
                <span key={engine} className="ai-cell">
                  <Dot mark="absent" />
                </span>
              ))}
            </BoardLine>
          ))}
        </BoardLines>
      ) : (
        <p className="ai-quiet">{t("previewEmpty")}</p>
      )}
    </section>
  );
}

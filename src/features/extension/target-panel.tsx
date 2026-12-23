import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { searchLink, type Target } from "@/features/extension/target";

import "./target-panel.css";

export async function ExtensionTarget({ alvo, custo, doLink = false, own = false, children }: { alvo: Target; custo?: string; doLink?: boolean; own?: boolean; children?: ReactNode }) {
  const t = await getTranslations("app.alvo");
  const title = alvo.name ?? alvo.keyword;
  const keyword = alvo.name && alvo.keyword ? alvo.keyword : null;
  const identifiers: Array<[string, string]> = [];
  if (alvo.placeId) identifiers.push([t("placeId"), alvo.placeId]);
  if (alvo.cid) identifiers.push([t("cid"), alvo.cid]);
  if (alvo.featureId) identifiers.push([t("feature"), alvo.featureId]);
  if (alvo.latitude !== null && alvo.longitude !== null) identifiers.push([alvo.keyword ? t("center") : t("pin"), `${alvo.latitude}, ${alvo.longitude}`]);
  return (
    <section className="oml-card cx-target" aria-labelledby="alvo-extensao" data-target="">
      <header className="cx-target-header">
        <div className="cx-target-title">
          <p className="oml-s" id="alvo-extensao">
            {own ? t("sectionBusiness") : doLink ? t("sectionLink") : t("section")}
          </p>
          {title ? <p className="oml-h2 cx-target-name">{title}</p> : null}
          {keyword ? (
            <p className="oml-s">
              {t("keyword")}: {keyword}
            </p>
          ) : null}
        </div>
        {alvo.cid ? (
          <p className="cx-target-links">
            <a href={searchLink(alvo.cid)} target="_blank" rel="noreferrer">
              {t("searchView")}
            </a>
            <a href={`https://maps.google.com/?cid=${alvo.cid}`} target="_blank" rel="noreferrer">
              {t("openMaps")}
            </a>
          </p>
        ) : null}
      </header>
      {custo ? (
        <p className="oml-s cx-target-cost">
          {custo}. {t("nothing")}
        </p>
      ) : null}
      {children}
      {identifiers.length ? (
        <details className="oml-fold oml-fold-line cx-target-identifiers">
          <summary>{t("identifiers")}</summary>
          <dl className="cx-target-rows">
            {identifiers.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
    </section>
  );
}

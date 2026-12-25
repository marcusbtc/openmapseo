import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { searchLink, type Target } from "@/features/extension/target";

import "./target-panel.css";

export async function ExtensionTarget({ alvo: target, custo: cost, doLink = false, own = false, children }: { alvo: Target; custo?: string; doLink?: boolean; own?: boolean; children?: ReactNode }) {
  const t = await getTranslations("app.alvo");
  const title = target.name ?? target.keyword;
  const keyword = target.name && target.keyword ? target.keyword : null;
  const identifiers: Array<[string, string]> = [];
  if (target.placeId) identifiers.push([t("placeId"), target.placeId]);
  if (target.cid) identifiers.push([t("cid"), target.cid]);
  if (target.featureId) identifiers.push([t("feature"), target.featureId]);
  if (target.latitude !== null && target.longitude !== null) identifiers.push([target.keyword ? t("center") : t("pin"), `${target.latitude}, ${target.longitude}`]);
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
        {target.cid ? (
          <p className="cx-target-links">
            <a href={searchLink(target.cid)} target="_blank" rel="noreferrer">
              {t("searchView")}
            </a>
            <a href={`https://maps.google.com/?cid=${target.cid}`} target="_blank" rel="noreferrer">
              {t("openMaps")}
            </a>
          </p>
        ) : null}
      </header>
      {cost ? (
        <p className="oml-s cx-target-cost">
          {cost}. {t("nothing")}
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

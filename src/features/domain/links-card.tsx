import { bandOf, isNewLink, strongestFirst } from "./board";
import { NAMED } from "./orbit";
import { dataDaApi, type Backlink } from "./read";
import type { AnalysisView } from "./store";
import { linkAnchor, type DomainTexts } from "./texts";

function Links({ links, first, readAt, month, t }: { links: readonly Backlink[]; first: number; readAt: Date; month: Intl.DateTimeFormat; t: DomainTexts }) {
  return (
    <ul className="dom-links">
      {links.map((link, index) => {
        const seen = dataDaApi(link.firstSeen);
        return (
          <li key={`${link.domain}|${link.url}`} id={linkAnchor(first + index)}>
            <span className="dom-strength" data-band={bandOf(link.strength)}>
              <span className="cx-only-reader">{t("strengthLabel")} </span>
              {link.strength ?? 0}
            </span>
            <div className="dom-link-text">
              <a className="dom-link" href={link.url} target="_blank" rel="noopener noreferrer nofollow">
                {link.domain}
              </a>
              <p className="oml-s">
                {link.anchor ? t("anchor", { text: link.anchor }) : t("noAnchor")}
                {seen ? ` · ${t("since", { when: month.format(seen) })}` : null}
              </p>
            </div>
            {isNewLink(seen, readAt) ? (
              <span className="oml-chip" data-tone="ok">
                {t("newLink")}
              </span>
            ) : null}
            {link.dofollow ? null : <span className="oml-chip">{t("nofollow")}</span>}
          </li>
        );
      })}
    </ul>
  );
}

export function LinksCard({ analysis, month, t }: { analysis: AnalysisView; month: Intl.DateTimeFormat; t: DomainTexts }) {
  const reading = analysis.backlinks;
  const links = strongestFirst(reading?.items ?? []);
  const list = { readAt: analysis.feitaEm, month, t };
  return (
    <section className="oml-card" aria-labelledby="dom-links">
      <div className="dom-title">
        <h2 id="dom-links" className="oml-h2">
          {t("linksTitle")}
        </h2>
        {links.length ? <p className="oml-s">{t("linksLede")}</p> : null}
      </div>
      {!reading ? (
        <p className="oml-p">{t("orbitEmpty")}</p>
      ) : links.length === 0 ? (
        <p className="oml-p">{reading.domains ? t("linksNotListed") : t("backlinksEmpty")}</p>
      ) : (
        <>
          <Links links={links.slice(0, NAMED)} first={0} {...list} />
          {links.length > NAMED ? (
            <details className="oml-fold oml-fold-line">
              <summary>{t("showMore", { n: links.length - NAMED })}</summary>
              <Links links={links.slice(NAMED)} first={NAMED} {...list} />
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}

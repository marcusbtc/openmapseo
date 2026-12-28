import { apiDate } from "./read";
import type { AnalysisView, DomainState } from "./store";
import type { DomainTexts } from "./texts";
import { TableScroll } from "@/ui/app/table-scroll";

export function AllNumbers({ analysis, number, usd, day, t }: { analysis: AnalysisView; number: Intl.NumberFormat; usd: Intl.NumberFormat; day: Intl.DateTimeFormat; t: DomainTexts }) {
  const organic = analysis.overview?.organic;
  const links = analysis.backlinks;
  const since = apiDate(links?.since ?? null);
  const facts: Array<[string, string]> = [];
  if (organic) {
    facts.push(
      [t("numbers.keywords"), number.format(organic.keywords)],
      [t("numbers.top3"), number.format(organic.top3)],
      [t("numbers.top10"), number.format(organic.top10)],
      [t("numbers.gained"), number.format(organic.newKeywords)],
      [t("numbers.lost"), number.format(organic.lostKeywords)],
      [t("numbers.value"), usd.format(organic.usdValue)],
      [t("numbers.paid"), number.format(organic.paidKeywords)],
    );
  }
  if (links) {
    facts.push([t("numbers.backlinks"), number.format(links.backlinks)], [t("numbers.nofollow"), number.format(links.nofollowDomains)], [t("numbers.broken"), number.format(links.broken)]);
    if (links.spam !== null) facts.push([t("numbers.spam"), t("outOf100", { n: links.spam })]);
    if (since) facts.push([t("numbers.since"), day.format(since)]);
  }
  return (
    <details className="oml-fold oml-fold-box">
      <summary>{t("numbersTitle")}</summary>
      <dl className="dom-numbers">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="oml-s">{t("readText")}</p>
    </details>
  );
}

export function EarlierAnalyses({ history, number, day, t }: { history: DomainState["history"]; number: Intl.NumberFormat; day: Intl.DateTimeFormat; t: DomainTexts }) {
  const shown = (value: number | null) => (value === null ? "—" : number.format(value));
  return (
    <details className="oml-fold oml-fold-box">
      <summary>{t("historyTitle")}</summary>
      <TableScroll label={t("historyTitle")}>
        <table className="oml-t oml-t-min-s oml-t-rowhead oml-t-open oml-t-tabular">
          <thead>
            <tr>
              <th scope="col">{t("colDate")}</th>
              <th scope="col">{t("strengthLabel")}</th>
              <th scope="col">{t("colSites")}</th>
              <th scope="col">{t("colVisits")}</th>
              <th scope="col">{t("numbers.keywords")}</th>
            </tr>
          </thead>
          <tbody>
            {history.map((reading) => (
              <tr key={reading.checkedAt.toISOString()}>
                <th scope="row">{day.format(reading.checkedAt)}</th>
                <td>{shown(reading.authority)}</td>
                <td>{shown(reading.domains)}</td>
                <td>{shown(reading.traffic)}</td>
                <td>{shown(reading.keywords)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </details>
  );
}

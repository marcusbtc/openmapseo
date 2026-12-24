import { shortPath } from "@/features/site-crawl/overview";

import type { AuditResult } from "./analyze";
import type { AuditTranslator } from "./words";

export function QuickPages({ pages, t }: { pages: AuditResult["pages"]; t: AuditTranslator }) {
  if (!pages.length) return <p className="oml-p">{t("pagesEmpty")}</p>;
  const once = [...new Map(pages.map((page) => [page.url, page])).values()];
  return (
    <ul className="site-quick">
      {once.map((page) => (
        <li key={page.url}>
          <a href={page.url} target="_blank" rel="noopener noreferrer nofollow">
            {shortPath(page.url)}
          </a>
          <span>{page.problems.map((problem) => t(`problem.${problem}`)).join(" · ")}</span>
        </li>
      ))}
    </ul>
  );
}

"use client";

import { MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { LeadsSearchForm } from "./search-form";
import { LeadsHistory } from "./search-history";
import { LeadsResults } from "./search-results";
import { useLeadsSearch, type LeadsSetup } from "./use-leads-search";
import { ViewOnlyNote, WriterOnly } from "@/ui/app/writer";

export function LeadsPanel(setup: LeadsSetup) {
  const t = useTranslations("app.leads");
  const resultTitle = useId();
  const historyTitle = useId();
  const errorId = useId();
  const leads = useLeadsSearch(setup);

  return (
    <div className="cx-leads">
      <div className="cx-leads-top">
        <WriterOnly instead={<ViewOnlyNote />}>
          <LeadsSearchForm setup={setup} leads={leads} errorId={errorId} />
        </WriterOnly>

        {setup.history.length > 0 ? <LeadsHistory history={setup.history} leads={leads} titleId={historyTitle} /> : null}
      </div>

      {leads.items ? (
        <LeadsResults items={leads.items} leads={leads} titleId={resultTitle} />
      ) : (
        <section className="oml-card cx-leads-intro">
          <span className="cx-leads-intro-icon" aria-hidden="true">
            <MapPin size={20} />
          </span>
          <div className="cx-leads-intro-text">
            <h2 className="oml-h2">{t("emptyTitle")}</h2>
            <p className="oml-s cx-leads-intro-body">{t("emptyBody")}</p>
          </div>
        </section>
      )}
    </div>
  );
}

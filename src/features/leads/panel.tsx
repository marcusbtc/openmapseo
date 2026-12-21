"use client";

import { useId } from "react";

import { LeadsSearchForm } from "./search-form";
import { LeadsHistory } from "./search-history";
import { LeadsResults } from "./search-results";
import { useLeadsSearch, type LeadsSetup } from "./use-leads-search";

export function LeadsPanel(setup: LeadsSetup) {
  const resultTitle = useId();
  const historyTitle = useId();
  const errorId = useId();
  const leads = useLeadsSearch(setup);

  return (
    <div className="cx-leads">
      <div className="cx-leads-top">
        <LeadsSearchForm setup={setup} leads={leads} errorId={errorId} />

        {setup.history.length > 0 ? <LeadsHistory history={setup.history} leads={leads} titleId={historyTitle} /> : null}
      </div>

      {leads.items ? <LeadsResults items={leads.items} leads={leads} titleId={resultTitle} /> : null}
    </div>
  );
}

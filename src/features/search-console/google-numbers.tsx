import { getLocale, getTranslations } from "next-intl/server";

import { siteDomain } from "@/features/reports/format";
import { searchConsoleState } from "@/platform/google-business/search-console";

import { hasNumbers } from "./model";
import { Notice, NotShownYet } from "./notice";
import { Results } from "./results";

export async function GoogleNumbers({ accountId, website }: { accountId: string; website: string | null }) {
  const [t, locale, state] = await Promise.all([getTranslations("app.searchConsole"), getLocale(), searchConsoleState(accountId, website)]);
  const site = siteDomain(website);
  if (state.tipo !== "conectado") return <Notice state={state} site={site} t={t} />;
  if (!hasNumbers(state.dados)) return <NotShownYet site={site ?? state.dados.property} t={t} />;
  return <Results data={state.dados} t={t} locale={locale} />;
}

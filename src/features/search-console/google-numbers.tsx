import { getLocale, getTranslations } from "next-intl/server";

import { siteDomain } from "@/features/reports/format";
import { searchConsoleState } from "@/platform/google-business/search-console";

import { hasNumbers } from "./model";
import { Notice, NotShownYet } from "./notice";
import { Results } from "./results";

export async function GoogleNumbers({ accountId, website }: { accountId: string; website: string | null }) {
  const [t, locale, state] = await Promise.all([getTranslations("app.searchConsole"), getLocale(), searchConsoleState(accountId, website)]);
  const site = siteDomain(website);
  if (state.type !== "conectado") return <Notice state={state} site={site} t={t} />;
  if (!hasNumbers(state.data)) return <NotShownYet site={site ?? state.data.property} t={t} />;
  return <Results data={state.data} t={t} locale={locale} />;
}

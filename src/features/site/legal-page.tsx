import { getLocale } from "next-intl/server";

import { Prose } from "@/demo/components/prose";
import { legalText, type LegalPage as Which } from "@/features/site/articles";
import { parseLocale } from "@/platform/i18n/locale";

export async function LegalPage({ which }: { which: Which }) {
  const page = legalText(which, parseLocale(await getLocale()));
  return (
    <article className="article">
      <h1 className="h1">{page.title}</h1>
      <p className="p">{page.lede}</p>
      <p className="s">{page.updated}</p>
      <Prose texto={page.body} />
    </article>
  );
}

import type { Metadata } from "next";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { KeywordsScreen } from "@/features/keywords/screen";
import type { KeywordTexts } from "@/features/keywords/copy";
import { screenTitle } from "@/demo/health";
import { runKeywordResearchAction } from "@/features/keywords/actions";
import { keywordForm } from "@/features/keywords/request";
import { keywordResearchCredits, storedResearch } from "@/features/keywords/store";
import { prisma } from "@/platform/db/prisma";
import { listKeywordLists } from "@/features/keyword-lists/store";
import { SaveToList } from "@/features/keyword-lists/save-research";
import { businessForPage } from "@/features/businesses/scoped-business";
import { can } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";

import { context } from "@/platform/app-context";
import "@/features/keywords/keywords.css";
import "@/features/keyword-lists/keyword-lists.css";
import { clientGuard } from "@/features/team/guard";
import { PageHeader } from "@/ui/app/page-header";

function text(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("keywords")) } };
}

export const dynamic = "force-dynamic";

type Search = { service?: string | string[]; synonyms?: string | string[]; neighborhoods?: string | string[]; failed?: string | string[] };

const FAILURES = ["limite", "provedor", "local", "saldo", "vazio"] as const;

export default async function KeywordsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const c = await context();
  if (!c) return null;
  const [sp, locale, messages] = await Promise.all([searchParams, getLocale(), getMessages()]);
  const texts = (messages as unknown as { app: { keywords: KeywordTexts } }).app.keywords;

  const prepared = await keywordForm(c.accountId ?? null, c.city, { service: text(sp.service), synonyms: text(sp.synonyms), neighborhoods: sp.neighborhoods === undefined ? undefined : text(sp.neighborhoods) });
  const { city, service } = prepared;
  const synonymsText = prepared.synonyms;
  const neighborhoodsText = prepared.neighborhoods;
  const failed = text(sp.failed);
  const failure = FAILURES.find((reason) => reason === failed) ?? null;
  const result = prepared.request && !failure ? storedResearch(prepared.request) : null;
  const terms = result?.tipo === "real" ? result.research.termos : null;
  const origin = result?.tipo === "real" ? result.nivel : "cidade";
  const waiting = Boolean(prepared.request) && !failure && !result;
  const balance = c.accountId ? ((await prisma.creditBalance.findUnique({ where: { accountId: c.accountId }, select: { balance: true } }))?.balance ?? 0) : 0;

  const scope = terms ? await currentScope() : null;
  const listTexts = (messages as unknown as { app: { keywordLists: { saveLabel: string; saveNew: string; saveShown: string; saving: string; savedTo: string; openList: string; errors: Record<string, string> } } }).app.keywordLists;
  const save =
    scope && terms && can(scope.papel, "escrever") ? (
      <SaveToList
        config={{
          lists: (await listKeywordLists(scope.accountId, scope.perfis)).map((l) => ({ id: l.id, name: l.name, profileId: l.profileId })),
          profileId: await businessForPage(undefined).then((open) => (open.state === "found" ? open.business.id : null)),
          newName: [service, city].filter(Boolean).join(" · ").slice(0, 80),
          texts: { label: listTexts.saveLabel, newList: listTexts.saveNew, save: listTexts.saveShown, saving: listTexts.saving, saved: listTexts.savedTo, open: listTexts.openList, errors: listTexts.errors },
        }}
        items={terms.map((x) => ({ keyword: x.texto, volume: x.volume.tipo === "numero" ? x.volume.valor : 0 }))}
      />
    ) : undefined;

  return (
    <div className="oml-page pk">
      <PageHeader title={texts.title} lede={texts.lede} />
      <KeywordsScreen cidade={city} service={service} synonyms={synonymsText} neighborhoods={neighborhoodsText} termos={terms} texts={texts} locale={locale} origem={origin} falha={failure} credits={keywordResearchCredits()} balance={balance} waiting={waiting} action={runKeywordResearchAction} save={save} />
    </div>
  );
}

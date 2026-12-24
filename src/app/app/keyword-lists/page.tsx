import type { Metadata } from "next";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { withBusiness, type PageQuery } from "@/features/businesses/address";
import { itemScreen } from "@/features/businesses/business-screen";
import { MAIN_FIRST } from "@/features/businesses/main-id";
import { suggestConfig } from "@/features/keyword-suggestions/config";
import { CreateListForm } from "@/features/keyword-lists/create-form";
import { ListEditor } from "@/features/keyword-lists/editor";
import { FirstList } from "@/features/keyword-lists/first-list";
import type { ListTexts } from "@/features/keyword-lists/list-editor-setup";
import { ListNumberTiles } from "@/features/keyword-lists/list-numbers";
import { ITEMS_MAX } from "@/features/keyword-lists/model";
import { listNumbers, nextStep } from "@/features/keyword-lists/overview";
import { hasScheduledWord, readPositions } from "@/features/keyword-lists/positions";
import { shownStep } from "@/features/keyword-lists/shown-step";
import { aiClusterCredits, freeClusters, listBusiness, listKeywordLists, readKeywordList, type ListDetail } from "@/features/keyword-lists/store";
import { keywordVolumeCredits, keywordVolumeOn } from "@/features/keywords/store";
import { keywordIdeasOn } from "@/features/keyword-suggestions/store";
import { can, sees } from "@/features/team/roles";
import { currentScope, type Scope } from "@/features/team/scope";
import { db } from "@/platform/db/db";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/keyword-lists/keyword-lists.css";
import "@/features/keyword-suggestions/suggestions.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("keywordLists")) } };
}

type Profile = { id: string; label: string };

async function listTexts(): Promise<ListTexts> {
  return ((await getMessages()) as unknown as { app: { keywordLists: ListTexts } }).app.keywordLists;
}

export default async function KeywordListsPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const scope = await currentScope();
  if (!scope) return null;
  const sp = await searchParams;
  const owner = typeof sp.list === "string" ? await listBusiness(scope.accountId, sp.list, scope.perfis) : null;
  const screen = await itemScreen("/app/keyword-lists", sp, owner ? async () => owner : null);
  if (screen.notice) return screen.notice;
  const businessId = screen.business?.id ?? null;
  const [t, texts] = await Promise.all([getTranslations("app.keywordLists"), listTexts()]);
  const [lists, profileRows] = await Promise.all([
    listKeywordLists(scope.accountId, scope.perfis),
    db.googleProfile.findMany({ where: { accountId: scope.accountId, active: true }, orderBy: MAIN_FIRST, select: { id: true, name: true, city: true } }),
  ]);
  const profiles = profileRows.filter((p) => sees(scope.perfis, p.id)).map((p) => ({ id: p.id, label: [p.name, p.city].filter(Boolean).join(" · ") }));
  const wanted = typeof sp.list === "string" ? sp.list : ((lists.find((l) => l.profileId === businessId) ?? lists.find((l) => l.profileId === null))?.id ?? null);
  const list = wanted ? await readKeywordList(scope.accountId, wanted, businessId, scope.perfis) : null;
  const createTexts = { name: t("name"), namePlaceholder: t("namePlaceholder"), profile: t("profile"), profileNone: t("profileNone"), create: t("create"), creating: t("creating"), errors: texts.errors };
  const form = can(scope.papel, "escrever") ? <CreateListForm key={businessId} profiles={profiles} initialProfile={businessId} t={createTexts} primary={!list} /> : null;
  const addressOf = (l: { id: string; profileId: string | null }) => withBusiness(`/app/keyword-lists?list=${encodeURIComponent(l.id)}`, profiles.some((p) => p.id === l.profileId) ? l.profileId : businessId);
  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      {lists.length === 0 && !wanted ? (
        <FirstList form={form} />
      ) : (
        <div className="kl-layout">
          <aside className="oml-card kl-side">
            <h2 id="kl-lists" className="oml-h3">
              {t("listsTitle")}
            </h2>
            <nav aria-labelledby="kl-lists">
              <ul className="kl-lists">
                {lists.map((l) => (
                  <li key={l.id}>
                    <Link className="kl-list-link" href={addressOf(l)} aria-current={l.id === list?.id ? "page" : undefined} data-keyword-list-link={l.id}>
                      <span>{l.name}</span>
                      <span className="oml-s">{t("listCount", { n: l.count })}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            {form ? (
              <details className="oml-fold oml-fold-line" open={!list || undefined}>
                <summary>{t("newTitle")}</summary>
                {form}
              </details>
            ) : null}
          </aside>
          {list ? (
            <OpenList key={list.id} list={list} scope={scope} businessId={businessId} profiles={profiles} texts={texts} />
          ) : (
            <section className="oml-empty">
              <p className="oml-p">{t(wanted ? "notFound" : "pickList")}</p>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

async function OpenList({ list, scope, businessId, profiles, texts }: { list: ListDetail; scope: Scope; businessId: string | null; profiles: Profile[]; texts: ListTexts }) {
  const { accountId, papel } = scope;
  const { items, aiClusters } = list;
  const canWrite = can(papel, "escrever");
  const [t, locale] = await Promise.all([getTranslations("app.keywordLists"), getLocale()]);
  const [positions, scheduled, suggest, ideasOn] = await Promise.all([
    businessId ? readPositions(accountId, businessId, items, locale) : {},
    businessId ? hasScheduledWord(accountId, businessId, items) : false,
    canWrite && businessId ? suggestConfig(accountId, businessId, { titleKey: "title" }) : null,
    keywordIdeasOn(),
  ]);
  const aiCredits = aiClusterCredits(items.length);
  const volumeCredits = keywordVolumeCredits();
  const aiGroups = ideasOn ? { label: t("groupAi", { n: aiCredits }), done: { free: t("groupedAi", { credits: 0 }), charged: t("groupedAi", { credits: aiCredits }) } } : null;
  const volume = keywordVolumeOn() ? { label: t(list.withVolume ? "updateVolume" : "addVolume", { n: volumeCredits }), done: { free: t("volumeAdded", { credits: 0 }), charged: t("volumeAdded", { credits: volumeCredits }) } } : null;
  const step = nextStep(items, positions, scheduled, { readVolume: canWrite && volume !== null, measure: canWrite && businessId !== null, schedule: can(papel, "gerirConta") });
  return (
    <ListEditor
      list={{ id: list.id, name: list.name, profileId: list.profileId, items, city: list.city, aiClusters: aiClusters?.clusters ?? null }}
      businessId={businessId}
      freeClusters={freeClusters(list)}
      positions={positions}
      profiles={profiles}
      t={texts}
      locale={locale}
      canWrite={canWrite}
      aiGroups={aiGroups}
      volume={volume}
      step={step ? await shownStep(step, list.id) : null}
      numbers={<ListNumberTiles numbers={listNumbers(items, positions)} />}
      suggest={suggest ? { ...suggest, volumeCredits: null } : null}
      itemsMax={ITEMS_MAX}
    />
  );
}

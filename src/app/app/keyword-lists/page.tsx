import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { suggestConfig } from "@/features/keyword-suggestions/config";
import { CreateListForm } from "@/features/keyword-lists/create-form";
import { ListEditor } from "@/features/keyword-lists/editor";
import type { ListTexts } from "@/features/keyword-lists/list-editor-setup";
import { ITEMS_MAX } from "@/features/keyword-lists/model";
import { aiClusterCredits, freeClusters, listKeywordLists, readKeywordList } from "@/features/keyword-lists/store";
import { keywordVolumeCredits, keywordVolumeOn } from "@/features/keywords/store";
import { keywordIdeasOn } from "@/features/keyword-suggestions/store";
import { clientGuard } from "@/features/team/guard";
import { can, sees } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import { db } from "@/platform/db/db";
import { dateFormatter } from "@/platform/i18n/dates";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/keyword-lists/keyword-lists.css";
import "@/features/keyword-suggestions/suggestions.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("keywordLists")) } };
}

export default async function KeywordListsPage({ searchParams }: { searchParams: Promise<{ list?: string | string[] }> }) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, sp, locale, messages] = await Promise.all([getTranslations("app.keywordLists"), searchParams, getLocale(), getMessages()]);
  const raw = (messages as unknown as { app: { keywordLists: ListTexts } }).app.keywordLists;
  const [lists, profileRows] = await Promise.all([
    listKeywordLists(scope.accountId, scope.perfis),
    db.googleProfile.findMany({ where: { accountId: scope.accountId, active: true }, orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }], select: { id: true, name: true, city: true } }),
  ]);
  const profiles = profileRows.filter((p) => sees(scope.perfis, p.id)).map((p) => ({ id: p.id, label: [p.name, p.city].filter(Boolean).join(" · ") }));
  const wanted = typeof sp.list === "string" ? sp.list : (lists[0]?.id ?? null);
  const list = wanted ? await readKeywordList(scope.accountId, wanted, scope.perfis) : null;
  const canWrite = can(scope.papel, "escrever");
  const suggestProfile = list?.profileId ?? profiles[0]?.id ?? null;
  const suggest = list && canWrite && suggestProfile ? await suggestConfig(scope.accountId, suggestProfile, { titleKey: "title" }) : null;
  const createTexts = { name: t("name"), namePlaceholder: t("namePlaceholder"), profile: t("profile"), profileNone: t("profileNone"), create: t("create"), creating: t("creating"), errors: raw.errors };
  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <div className="kl-layout">
        <aside className="oml-col kl-side">
          <nav className="oml-card oml-col" aria-labelledby="kl-lists">
            <h2 id="kl-lists" className="oml-h3">
              {t("listsTitle")}
            </h2>
            {lists.length ? (
              <ul className="kl-lists">
                {lists.map((l) => (
                  <li key={l.id}>
                    <Link className="kl-list-link" href={`/app/keyword-lists?list=${encodeURIComponent(l.id)}`} aria-current={l.id === list?.id ? "page" : undefined} data-keyword-list-link={l.id}>
                      <span>{l.name}</span>
                      <span className="oml-s">{t("listCount", { n: l.count })}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="oml-s">{t("listsEmpty")}</p>
            )}
          </nav>
          {canWrite ? (
            <section className="oml-card oml-col" aria-labelledby="kl-new">
              <h2 id="kl-new" className="oml-h3">
                {t("newTitle")}
              </h2>
              <CreateListForm profiles={profiles} initialProfile={profiles[0]?.id ?? null} t={createTexts} primary={!list} />
            </section>
          ) : null}
        </aside>
        {list ? (
          <ListEditor
            key={list.id}
            list={{ id: list.id, name: list.name, profileId: list.profileId, items: list.items, city: list.city, aiClusters: list.aiClusters ? { clusters: list.aiClusters.clusters, builtAt: dateFormatter(locale, { dateStyle: "medium" }).format(list.aiClusters.builtAt) } : null }}
            freeClusters={freeClusters(list)}
            profiles={profiles}
            t={raw}
            locale={locale}
            canWrite={canWrite}
            aiPrice={(await keywordIdeasOn()) ? t("groupAi", { n: aiClusterCredits(list.items.length) }) : null}
            volumePrice={keywordVolumeOn() ? t("addVolume", { n: keywordVolumeCredits() }) : null}
            suggest={suggest}
            itemsMax={ITEMS_MAX}
          />
        ) : wanted ? (
          <section className="oml-empty">
            <p className="oml-p">{t("notFound")}</p>
          </section>
        ) : null}
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { isBillingOn } from "@/features/billing/mode";
import { withBusiness, type PageQuery } from "@/features/businesses/address";
import { itemScreen } from "@/features/businesses/business-screen";
import { MAIN_FIRST } from "@/features/businesses/main-id";
import { DEFAULT_SPACING } from "@/features/grid/lattice";
import { DEFAULT_LEVEL, DEFAULT_SIZE, gridCost } from "@/features/grid/model";
import { previewPlace } from "@/features/grid/store";
import { suggestConfig } from "@/features/keyword-suggestions/config";
import { keywordIdeasOn } from "@/features/keyword-suggestions/store";
import { ListScreen } from "@/features/keyword-lists/list-screen";
import type { BoardSetup } from "@/features/keyword-lists/list-setup";
import { ITEMS_MAX } from "@/features/keyword-lists/model";
import { NoList } from "@/features/keyword-lists/no-list";
import { topicGroups } from "@/features/keyword-lists/overview";
import { readPositions, scheduledWords } from "@/features/keyword-lists/positions";
import { aiClusterCredits, freeClusters, listBusiness, listKeywordLists, readKeywordList, type ListDetail } from "@/features/keyword-lists/store";
import { keywordVolumeCredits, keywordVolumeOn } from "@/features/keywords/store";
import { can, sees } from "@/features/team/roles";
import { currentScope, type Scope } from "@/features/team/scope";
import { canSchedule } from "@/features/tracking/schedule-right";
import { db } from "@/platform/db/db";

import "@/features/home/dashboard.css";
import "@/features/keyword-lists/keyword-lists.css";
import "@/features/keyword-suggestions/suggestions.css";

export const dynamic = "force-dynamic";

const READING_COST = gridCost(DEFAULT_LEVEL, DEFAULT_SIZE * DEFAULT_SIZE);

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("keywordLists")) } };
}

type Profile = { id: string; label: string };

export default async function KeywordListsPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const scope = await currentScope();
  if (!scope) return null;
  const sp = await searchParams;
  const owner = typeof sp.list === "string" ? await listBusiness(scope.accountId, sp.list, scope.perfis) : null;
  const screen = await itemScreen("/app/keyword-lists", sp, owner ? async () => owner : null);
  if (screen.notice) return screen.notice;
  const businessId = screen.business?.id ?? null;
  const canWrite = can(scope.papel, "escrever");
  const [lists, profileRows, place, suggest] = await Promise.all([
    listKeywordLists(scope.accountId, scope.perfis),
    db.googleProfile.findMany({ where: { accountId: scope.accountId, active: true }, orderBy: MAIN_FIRST, select: { id: true, name: true, city: true } }),
    businessId ? previewPlace(scope.accountId, businessId) : null,
    canWrite && businessId ? suggestConfig(scope.accountId, businessId, { titleKey: "title" }) : null,
  ]);
  const profiles = profileRows.filter((p) => sees(scope.perfis, p.id)).map((p) => ({ id: p.id, label: [p.name, p.city].filter(Boolean).join(" · ") }));
  const wanted = typeof sp.list === "string" ? sp.list : ((lists.find((l) => l.profileId === businessId) ?? lists.find((l) => l.profileId === null))?.id ?? null);
  const list = wanted ? await readKeywordList(scope.accountId, wanted, businessId, scope.perfis) : null;
  const center = place?.position ?? null;
  const setup: BoardSetup = {
    businessId,
    lists: lists.map((l) => ({
      id: l.id,
      name: l.name,
      count: l.count,
      href: withBusiness(`/app/keyword-lists?list=${encodeURIComponent(l.id)}`, profiles.some((p) => p.id === l.profileId) ? l.profileId : businessId),
    })),
    place: { center, business: center, spacing: DEFAULT_SPACING, size: DEFAULT_SIZE },
    suggest: suggest ? { ...suggest, volumeCredits: null } : null,
    canWrite,
    itemsMax: ITEMS_MAX,
  };
  return <div className="oml-page">{list ? <OpenList key={list.id} list={list} scope={scope} setup={setup} profiles={profiles} /> : <NoList key={businessId} setup={setup} missing={wanted !== null} />}</div>;
}

async function OpenList({ list, scope, setup, profiles }: { list: ListDetail; scope: Scope; setup: BoardSetup; profiles: Profile[] }) {
  const { accountId } = scope;
  const { items, aiClusters } = list;
  const { businessId } = setup;
  const locale = await getLocale();
  const [positions, scheduled, schedule, ideasOn, credit] = await Promise.all([
    businessId ? readPositions(accountId, businessId, items, locale) : {},
    businessId ? scheduledWords(accountId, businessId, items) : [],
    canSchedule(),
    keywordIdeasOn(),
    db.creditBalance.findUnique({ where: { accountId }, select: { balance: true } }),
  ]);
  const balance = credit?.balance ?? 0;
  return (
    <ListScreen
      setup={{
        ...setup,
        list: { id: list.id, name: list.name, profileId: list.profileId, items, city: list.city, country: list.country, topics: topicGroups(items, aiClusters?.clusters ?? freeClusters(list)), topicsByAi: aiClusters !== null, positions, scheduled },
        profiles,
        canSchedule: schedule && businessId !== null,
        measuring: { credits: READING_COST, balance, mustAddCredits: isBillingOn() && balance < READING_COST },
        volumeCredits: keywordVolumeOn() ? keywordVolumeCredits() : null,
        aiCredits: ideasOn ? aiClusterCredits(items.length) : null,
      }}
    />
  );
}

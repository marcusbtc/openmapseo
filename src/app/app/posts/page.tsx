import { screenTitle } from "@/demo/health";
import { getLocale, getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { dirPosts, readScheduleFrom } from "@/features/posts/archive";
import { dayOf, gradeDoMes } from "@/features/posts/model";
import { aiWritingOn, AI_DRAFT_ITEM } from "@/features/posts/writing/ai-drafts";
import { aiImagesOn, POST_IMAGE_ITEM } from "@/features/posts/images/ai-image";
import { readLibrary } from "@/features/posts/images/image-library";
import { readProfileBrand } from "@/features/profile-brand/store";
import { businessPlace } from "@/features/businesses/region-store";
import { businessLanguage } from "@/features/businesses/region";
import { googleOwner } from "@/features/posts/owner";
import { readPublications } from "@/features/posts/published";
import { googleConnected, readSchedules } from "@/features/posts/scheduling/scheduler";
import { FALLBACK_TIME_ZONE, todayIn } from "@/features/posts/scheduling/time-zone";
import { quote } from "@/features/gbp/prices";

import { businessScreen } from "@/features/businesses/business-screen";
import type { PageQuery } from "@/features/businesses/address";
import { PostCalendar } from "@/features/posts/calendar/calendar";
import { readView } from "@/features/posts/calendar/calendar-views";
import "@/ui/app/reviews-posts.css";
import "@/features/posts/posts.css";
import "@/features/posts/posts-page.css";
import "@/features/posts/dashboard.css";
import "@/features/posts/images/image-studio.css";
import { currentScope } from "@/features/team/scope";
import { postTargets } from "@/features/posts/scheduling/multi-profile";
import { agendaOfBusiness, onlyPosts, visibleAgenda } from "@/features/posts/post-scope";
import { postHomes, settleLegacyBusinesses } from "@/features/posts/post-business";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("posts")) } };
}

export default async function PostsPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const sp = await searchParams;
  const screen = await businessScreen("/app/posts", sp);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const { accountId } = scope;
  const businessId = screen.business?.id ?? null;
  await settleLegacyBusinesses(accountId);
  const [reading, homes] = await Promise.all([readScheduleFrom(dirPosts(), accountId), postHomes(accountId)]);
  const agenda = agendaOfBusiness(visibleAgenda(reading.ok ? reading.agenda : { posts: [] }, { allowed: scope.perfis, main: homes.main }), businessId, homes);
  const today = todayIn(agenda.timeZone ?? FALLBACK_TIME_ZONE);
  const todayKey = dayOf(today);
  if (!todayKey) return null;
  const calendarView = readView(sp.view);
  const focusDay = typeof sp.day === "string" && dayOf(sp.day) ? sp.day : today;
  const mes = typeof sp.day === "string" ? focusDay.slice(0, 7) : typeof sp.mes === "string" && gradeDoMes(sp.mes) ? sp.mes : today.slice(0, 7);
  const t = await getTranslations("app.calendario");
  const [schedules, publications, connected, owner, locale, profiles, place] = await Promise.all([
    readSchedules(accountId, agenda.posts.map((post) => post.id)),
    readPublications(dirPosts(), accountId).then((all) => onlyPosts(all, agenda)),
    googleConnected(accountId),
    googleOwner(),
    getLocale(),
    postTargets(accountId, scope.perfis, businessId),
    businessPlace(accountId, businessId),
  ]);
  const ilegivel = !reading.ok && reading.erro === "ilegivel";
  const notice = ilegivel ? t("unreadable") : null;
  const canStore = reading.ok || reading.erro === "ausente";

  const vista = sp.ver === "escrever" ? "escrever" : "calendario";
  const id = typeof sp.id === "string" && sp.id ? sp.id : null;
  const business = screen.business?.name ?? t("yourBusiness");
  const defaultLanguage = businessLanguage(place, locale);
  const [imagesOn, brand, library] = await Promise.all([aiImagesOn(), businessId ? readProfileBrand(accountId, businessId) : null, readLibrary(accountId, businessId)]);
  const imageAi = imagesOn ? { price: quote(POST_IMAGE_ITEM), logoUrl: brand?.logoUrl ?? null, references: brand?.references ?? [], library } : null;

  return (
    <div className="oml-page ap">
      <PostCalendar
        key={businessId}
        businessId={businessId}
        initialSchedule={agenda}
        canStore={canStore}
        mes={mes}
        hoje={today}
        business={business}
        aviso={notice}
        initialView={vista}
        initialId={id}
        schedules={schedules}
        publications={publications}
        connected={connected}
        canSchedule={!("erro" in owner)}
        aiOn={await aiWritingOn()}
        aiPrice={quote(AI_DRAFT_ITEM)}
        imageAi={imageAi}
        defaultLanguage={defaultLanguage}
        profiles={profiles.map((profile) => ({ id: profile.id, name: profile.name }))}
        calendarView={calendarView}
        focusDay={focusDay}
      />
    </div>
  );
}

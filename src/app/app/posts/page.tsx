import { screenTitle } from "@/demo/health";
import { getLocale, getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { dirPosts, readScheduleFrom } from "@/features/posts/archive";
import { dayOf, gradeDoMes } from "@/features/posts/model";
import { aiWritingOn, AI_DRAFT_ITEM } from "@/features/posts/ai-drafts";
import { aiImagesOn, imageFacts, POST_IMAGE_ITEM, promptPartsFor } from "@/features/posts/ai-image";
import { activeBusinessPlace } from "@/features/businesses/region-store";
import { businessLanguage } from "@/features/businesses/region";
import { googleOwner } from "@/features/posts/owner";
import { readPublications } from "@/features/posts/published";
import { googleConnected, readSchedules } from "@/features/posts/scheduler";
import { FALLBACK_TIME_ZONE, todayIn } from "@/features/posts/time-zone";
import { quote } from "@/features/gbp/prices";

import { context } from "@/platform/app-context";
import { PostCalendar } from "@/features/posts/calendar";
import { readView } from "@/features/posts/calendar-views";
import "@/ui/app/reviews-posts.css";
import "@/features/posts/posts.css";
import "@/features/posts/posts-page.css";
import { clientGuard } from "@/features/team/guard";
import { currentScope } from "@/features/team/scope";
import { postTargets } from "@/features/posts/multi-profile";
import { onlyPosts, visibleAgenda } from "@/features/posts/post-scope";
import { settleLegacyBusinesses } from "@/features/posts/post-business";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("posts")) } };
}

export default async function PostsPage({ searchParams }: { searchParams: Promise<{ mes?: string; ver?: string; id?: string; view?: string; day?: string }> }) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const c = await context();
  if (!c) return null;
  const sp = await searchParams;
  if (c.accountId) await settleLegacyBusinesses(c.accountId);
  const reading = c.accountId ? await readScheduleFrom(dirPosts(), c.accountId) : { ok: false as const, erro: "ausente" as const };
  const scope = await currentScope();
  const agenda = visibleAgenda(reading.ok ? reading.agenda : { posts: [] }, scope ? scope.perfis : []);
  const today = todayIn(agenda.timeZone ?? FALLBACK_TIME_ZONE);
  const todayKey = dayOf(today);
  if (!todayKey) return null;
  const calendarView = readView(sp.view);
  const focusDay = typeof sp.day === "string" && dayOf(sp.day) ? sp.day : today;
  const mes = calendarView !== "month" ? focusDay.slice(0, 7) : typeof sp.mes === "string" && gradeDoMes(sp.mes) ? sp.mes : today.slice(0, 7);
  const t = await getTranslations("app.calendario");
  const accountId = c.accountId;
  const [schedules, publications, connected, owner, locale, profiles, place] = await Promise.all([
    accountId ? readSchedules(accountId).then((all) => onlyPosts(all, agenda)) : {},
    accountId ? readPublications(dirPosts(), accountId).then((all) => onlyPosts(all, agenda)) : {},
    accountId ? googleConnected(accountId) : false,
    googleOwner(),
    getLocale(),
    accountId ? postTargets(accountId, scope?.perfis ?? null) : [],
    activeBusinessPlace(accountId),
  ]);
  const ilegivel = !reading.ok && reading.erro === "ilegivel";
  const notice = ilegivel ? t("unreadable") : null;
  const canStore = Boolean(c.accountId) && (reading.ok || (!reading.ok && reading.erro === "ausente"));

  const vista = sp.ver === "escrever" ? "escrever" : "calendario";
  const id = typeof sp.id === "string" && sp.id ? sp.id : null;
  const business = c.businessName || t("yourBusiness");
  const defaultLanguage = businessLanguage(place, locale);
  const imageAi = accountId && (await aiImagesOn()) ? { price: quote(POST_IMAGE_ITEM), parts: promptPartsFor(defaultLanguage, await imageFacts(accountId)) } : null;

  return (
    <div className="oml-page ap">
      <PostCalendar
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

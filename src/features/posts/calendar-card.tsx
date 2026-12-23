"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import Link from "@/ui/app/link";

import { CalendarBoard } from "./calendar-board";
import { MonthGrid, MonthList } from "./calendar-month";
import { addMes, calendarHref, CALENDAR_VIEWS, hrefVista, shiftDay } from "./calendar-views";
import { POST_KIND_ATTR, postsDoMes } from "./model";
import { KINDS } from "./post-fields";
import type { CalendarSetup, PostCalendarState } from "./use-post-calendar";
import type { PostScheduling } from "./use-post-scheduling";

export function CalendarCard({ setup, calendar, scheduling }: { setup: CalendarSetup; calendar: PostCalendarState; scheduling: PostScheduling }) {
  const { mes, hoje, schedules, calendarView, focusDay } = setup;
  const { agenda, texts, defaultDay, statusFor, pieceName, irPara, layoutMode, setLayoutMode, isNarrow } = calendar;
  const { planMove } = scheduling;
  const t = useTranslations("app.calendario");
  const tp = useTranslations("app.posts");
  const locale = useLocale();
  const doMes = postsDoMes(agenda.posts, mes);
  const first = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1, 1));
  const focus = focusDay ?? defaultDay;
  const week = calendarView === "week" ? [shiftDay(focus, -new Date(`${focus}T00:00:00Z`).getUTCDay()), shiftDay(focus, 6 - new Date(`${focus}T00:00:00Z`).getUTCDay())] : null;
  const periodTitle =
    calendarView === "month"
      ? new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: "long", year: "numeric" }).format(first)
      : week
        ? new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).formatRange(new Date(`${week[0]}T00:00:00Z`), new Date(`${week[1]}T00:00:00Z`)).replace(/\s+/g, " ")
        : new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${focus}T00:00:00Z`));
  const showsToday = calendarView === "month" ? mes === hoje.slice(0, 7) : calendarView === "week" ? Boolean(week && week[0] <= hoje && hoje <= week[1]) : focus === hoje;

  return (
    <section className="oml-card ap-cal" data-view-mode={layoutMode} aria-label={t("titleCalendar")}>
      <nav className="oml-seg ap-views" aria-label={t("views.label")}>
        {CALENDAR_VIEWS.map((view) => (
          <Link key={view} href={calendarHref(view, view === "month" ? `${mes}-01` : focus)} scroll={false} aria-current={calendarView === view ? "page" : undefined}>
            {t(`views.${view}`)}
          </Link>
        ))}
      </nav>
      <div className="oml-row oml-sp ap-cal-toolbar">
        <div className="oml-row ap-cal-month">
          <Link href={calendarView === "month" ? hrefVista("calendario", addMes(mes, -1), null) : calendarHref(calendarView, shiftDay(focus, calendarView === "week" ? -7 : -1))} className="oml-btn3 ap-arrow" aria-label={t(calendarView === "month" ? "prevMonth" : calendarView === "week" ? "views.prevWeek" : "views.prevDay")} scroll={false}>
            <ChevronLeft size={18} strokeWidth={1.5} aria-hidden="true" />
          </Link>
          <h2 className="oml-h2 ap-cal-title">{periodTitle}</h2>
          <Link href={calendarView === "month" ? hrefVista("calendario", addMes(mes, 1), null) : calendarHref(calendarView, shiftDay(focus, calendarView === "week" ? 7 : 1))} className="oml-btn3 ap-arrow" aria-label={t(calendarView === "month" ? "nextMonth" : calendarView === "week" ? "views.nextWeek" : "views.nextDay")} scroll={false}>
            <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
          </Link>
          {!showsToday ? (
            <Link href={calendarView === "month" ? "/app/posts" : calendarHref(calendarView, hoje)} className="oml-btn3 oml-sm" scroll={false}>
              {t("today")}
            </Link>
          ) : null}
        </div>
        <div className="oml-row ap-cal-controls">
          {calendarView === "month" ? (
            <div className="oml-seg" role="group" aria-label={t("titleCalendar")}>
              <button
                type="button"
                aria-pressed={layoutMode === "calendar" || (layoutMode === "auto" && !isNarrow)}
                onClick={() => setLayoutMode("calendar")}
              >
                {tp("viewCalendar")}
              </button>
              <button
                type="button"
                aria-pressed={layoutMode === "agenda" || (layoutMode === "auto" && isNarrow)}
                onClick={() => setLayoutMode("agenda")}
              >
                {tp("viewAgenda")}
              </button>
            </div>
          ) : null}
          <div className="oml-row ap-cal-legend">
            {calendarView === "month" ? <span>{t("postsThisMonth", { count: doMes.length })}</span> : null}
            <ul className="oml-row" aria-label={t("legend")}>
              {KINDS.map((kind) => (
                <li key={kind} className="ap-type" data-type={POST_KIND_ATTR[kind]}>
                  {texts.tipo[kind]}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      {calendarView === "month" ? (
        <MonthGrid setup={setup} calendar={calendar} doMes={doMes} />
      ) : (
        <>
          <div className="ap-board-scroll">
            <CalendarBoard
              view={calendarView}
              focusDay={focus}
              today={hoje}
              locale={locale}
              posts={agenda.posts}
              schedules={schedules}
              statusFor={statusFor}
              pieceName={pieceName}
              texts={{ allDay: t("views.allDay"), dayLink: (label) => t("views.openDay", { day: label }), slot: (label) => t("views.slot", { slot: label }), empty: t("views.emptyDay") }}
              onOpen={(id) => irPara("escrever", id)}
              onPlan={planMove}
            />
          </div>
          <p className="oml-s">{t("views.dragHint")}</p>
        </>
      )}
      <MonthList setup={setup} calendar={calendar} doMes={doMes} />
    </section>
  );
}

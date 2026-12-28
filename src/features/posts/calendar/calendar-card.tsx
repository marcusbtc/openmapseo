"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import Link from "@/ui/app/link";

import { CalendarBoard } from "./calendar-board";
import { MonthGrid, MonthList } from "./calendar-month";
import { addMonth, calendarHref, CALENDAR_VIEWS, shiftDay, shortDay, weekOf } from "./calendar-views";
import { postsOfMonth } from "../model";
import type { PostStatus } from "../schedule-rules";
import type { CalendarSetup, PostCalendarState } from "./use-post-calendar";
import type { PostScheduling } from "../scheduling/use-post-scheduling";

const LEGEND: readonly PostStatus[] = ["draft", "scheduled", "published", "failed"];

export function CalendarCard({ setup, calendar, scheduling }: { setup: CalendarSetup; calendar: PostCalendarState; scheduling: PostScheduling }) {
  const { month, today, schedules, calendarView, focusDay } = setup;
  const { schedule, defaultDay, statusFor, statusLabel, pieceName, goTo } = calendar;
  const { planMove } = scheduling;
  const t = useTranslations("app.calendario");
  const locale = useLocale();
  const postsInMonth = postsOfMonth(schedule.posts, month);
  const focus = focusDay ?? defaultDay;
  const date = (day: string) => new Date(`${day}T00:00:00Z`);
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...options });

  function period() {
    if (calendarView === "week") {
      const week = weekOf(focus);
      return {
        title: format({ day: "numeric", month: "short", year: "numeric" }).formatRange(date(week[0]), date(week[6])).replace(/\s+/g, " "),
        before: { href: calendarHref("week", shiftDay(focus, -7)), label: t("views.prevWeek") },
        after: { href: calendarHref("week", shiftDay(focus, 7)), label: t("views.nextWeek") },
        showsToday: week[0] <= today && today <= week[6],
      };
    }
    if (calendarView === "day") {
      return {
        title: format({ weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(date(focus)),
        before: { href: calendarHref("day", shiftDay(focus, -1)), label: t("views.prevDay") },
        after: { href: calendarHref("day", shiftDay(focus, 1)), label: t("views.nextDay") },
        showsToday: focus === today,
      };
    }
    return {
      title: format({ month: "long", year: "numeric" }).format(date(`${month}-01`)),
      before: { href: calendarHref(calendarView, `${addMonth(month, -1)}-01`), label: t("prevMonth") },
      after: { href: calendarHref(calendarView, `${addMonth(month, 1)}-01`), label: t("nextMonth") },
      showsToday: month === today.slice(0, 7),
    };
  }

  const { title, before, after, showsToday } = period();
  const keptDay = calendarView === "month" || calendarView === "list" ? defaultDay : focus;

  return (
    <section className="oml-card" aria-label={t("titleCalendar")}>
      <div className="oml-row oml-sp ap-cal-toolbar">
        <div className="oml-row ap-cal-month">
          <Link href={before.href} className="oml-btn3 ap-arrow" aria-label={before.label} scroll={false}>
            <ChevronLeft size={20} aria-hidden="true" />
          </Link>
          <h2 className="oml-h2 ap-cal-title">{title}</h2>
          <Link href={after.href} className="oml-btn3 ap-arrow" aria-label={after.label} scroll={false}>
            <ChevronRight size={20} aria-hidden="true" />
          </Link>
          {!showsToday ? (
            <Link href={calendarHref(calendarView, today)} className="oml-btn3 oml-sm" scroll={false}>
              {t("today")}
            </Link>
          ) : null}
        </div>
        <nav className="oml-seg ap-views" aria-label={t("views.label")}>
          {CALENDAR_VIEWS.map((view) => (
            <Link key={view} href={calendarHref(view, keptDay)} scroll={false} aria-current={calendarView === view ? "page" : undefined}>
              {t(`views.${view}`)}
            </Link>
          ))}
        </nav>
      </div>
      {calendarView === "month" ? <MonthGrid setup={setup} calendar={calendar} postsInMonth={postsInMonth} /> : null}
      {calendarView === "month" || calendarView === "list" ? <MonthList setup={setup} calendar={calendar} postsInMonth={postsInMonth} /> : null}
      {calendarView === "week" || calendarView === "day" ? (
        <div className="ap-board-scroll">
          <CalendarBoard
            view={calendarView}
            focusDay={focus}
            today={today}
            locale={locale}
            posts={schedule.posts}
            schedules={schedules}
            statusFor={statusFor}
            pieceName={pieceName}
            texts={{ allDay: t("views.allDay"), dayLink: (label) => t("views.openDay", { day: label }), slot: (label) => t("views.slot", { slot: label }), empty: t("views.emptyDay"), write: (day) => t("dash.writeForDay", { day: shortDay(day, locale) }) }}
            onOpen={(id) => goTo("escrever", id)}
            onWrite={(day) => goTo("escrever", null, { day })}
            onPlan={planMove}
          />
        </div>
      ) : null}
      {calendarView === "list" ? null : (
        <div className="ap-cal-foot">
          <ul className="ap-cal-legend" aria-label={t("statusLegend")}>
            {LEGEND.map((status) => (
              <li key={status} data-status={status}>
                {statusLabel(status)}
              </li>
            ))}
          </ul>
          <p className="oml-s">{calendarView === "month" ? t("dragHint") : t("views.dragHint")}</p>
        </div>
      )}
    </section>
  );
}

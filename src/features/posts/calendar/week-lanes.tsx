"use client";

import { Check, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { dayAndMonth, shortDay } from "./calendar-views";
import type { Post } from "../model";
import type { PostWeek } from "../overview";
import { PostThumb } from "../images/post-thumb";
import { StatusIcon } from "../status-chip";
import type { CalendarSetup, PostCalendarState } from "./use-post-calendar";
import { useCanWrite } from "@/ui/app/writer";

const SHOWN = 2;

function weekRange({ start, end }: PostWeek, locale: string): string {
  if (start.slice(0, 7) !== end.slice(0, 7)) return `${dayAndMonth(start, locale)} – ${dayAndMonth(end, locale)}`;
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "short" }).formatRange(new Date(`${start}T00:00:00Z`), new Date(`${end}T00:00:00Z`)).replace(/\s+/g, " ");
}

export function WeekLanes({ weeks, setup, calendar }: { weeks: PostWeek[]; setup: CalendarSetup; calendar: PostCalendarState }) {
  const canWrite = useCanWrite();
  const { today, schedules } = setup;
  const { statusFor, statusLabel, pieceName, goTo } = calendar;
  const t = useTranslations("app.calendario.dash");
  const locale = useLocale();

  function when(post: Post): string {
    const schedule = schedules[post.id];
    const day = shortDay(post.dia, locale);
    return schedule && schedule.localDay === post.dia ? `${day}, ${schedule.localTime}` : day;
  }

  return (
    <ol className="pd-weeks" aria-label={t("weeksLabel")}>
      {weeks.map((week, index) => {
        const range = weekRange(week, locale);
        const name = index === 0 ? t("thisWeek") : index === 1 ? t("nextWeek") : t("inWeeks", { n: index });
        const shown = week.posts.length > SHOWN ? [...week.posts].sort((a, b) => Number(a.dia < today) - Number(b.dia < today)).slice(0, SHOWN) : week.posts;
        const more = week.posts.length - shown.length;
        return (
          <li key={week.start} className="pd-week" data-covered={week.covered ? "true" : undefined}>
            <h3 className="pd-week-name">
              <span className="pd-week-mark" aria-hidden="true">
                {week.covered ? <Check size={16} /> : null}
              </span>
              <span>
                {name}
                <small>{range}</small>
              </span>
            </h3>
            {shown.map((post) => {
              const status = statusFor(post);
              return (
                <button key={post.id} type="button" className="pd-post" data-status={status} aria-label={pieceName(post)} onClick={() => goTo("escrever", post.id)}>
                  <PostThumb post={post} size={24} />
                  <span className="pd-post-text">
                    <strong>{post.titulo}</strong>
                    <span>{when(post)}</span>
                    <span className="pd-post-status">
                      <StatusIcon status={status} />
                      {statusLabel(status)}
                    </span>
                  </span>
                </button>
              );
            })}
            {more > 0 ? <p className="pd-more">{t("more", { n: more })}</p> : null}
            {canWrite && !week.posts.length ? (
              <button type="button" className="pd-gap" aria-label={t("writeForWeek", { week: range })} onClick={() => goTo("escrever", null, { day: week.start < today ? today : week.start })}>
                <Plus size={20} aria-hidden="true" />
                {t("gap")}
              </button>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

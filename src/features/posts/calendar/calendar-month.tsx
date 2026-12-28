"use client";

import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { DragEvent } from "react";

import { calendarHref, shortDay, weekdays } from "./calendar-views";
import { monthGrid, POST_KIND_ATTR, type Post } from "../model";
import { PostThumb } from "../images/post-thumb";
import { StatusChip, StatusIcon } from "../status-chip";
import type { CalendarSetup, PostCalendarState } from "./use-post-calendar";
import Link from "@/ui/app/link";
import { useCanWrite } from "@/ui/app/writer";

const BARS_PER_DAY = 3;

type Props = { setup: CalendarSetup; calendar: PostCalendarState; postsInMonth: Post[] };

export function MonthGrid({ setup, calendar, postsInMonth }: Props) {
  const { month, today } = setup;
  const { statusFor, pieceName, goTo, applyCommand, dropDay, setDropDay } = calendar;
  const t = useTranslations("app.calendario");
  const locale = useLocale();
  const canWrite = useCanWrite();
  const grid = monthGrid(month);
  const trailing = grid ? (7 - ((grid.empty + grid.days.length) % 7)) % 7 : 0;

  function release(day: string) {
    return {
      onDragOver: (event: DragEvent) => {
        event.preventDefault();
        if (dropDay !== day) setDropDay(day);
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDropDay((current) => (current === day ? null : current));
        }
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        setDropDay(null);
        const id = event.dataTransfer.getData("text/plain");
        if (id) applyCommand({ tipo: "mover", id, dia: day });
      },
    };
  }

  return (
    <div className="ap-cal-grid">
      {weekdays(locale).map((day) => (
        <span key={day} className="oml-s ap-cal-week">
          {day}
        </span>
      ))}
      {grid ? Array.from({ length: grid.empty }, (_, index) => <div key={`blank-${index}`} className="ap-cal-blank" />) : null}
      {grid?.days.map((day) => {
        const posts = postsInMonth.filter((item) => item.dia === day);
        return (
          <div
            key={day}
            className="ap-cal-day"
            data-today={day === today ? "true" : undefined}
            data-past={day < today ? "true" : undefined}
            data-drop-target={dropDay === day ? "true" : undefined}
            {...release(day)}
          >
            <Link className="ap-day-open" href={calendarHref("day", day)} scroll={false} prefetch={false} aria-label={t("views.openDayPosts", { day: shortDay(day, locale), n: posts.length })} />
            <span className="oml-mono ap-cal-num">{Number(day.slice(8))}</span>
            <span className="ap-day-bars" aria-hidden="true">
              {posts.slice(0, BARS_PER_DAY).map((item) => (
                <span key={item.id} className="ap-day-bar" data-status={statusFor(item)} />
              ))}
            </span>
            {canWrite && day >= today ? (
              <button type="button" className="ap-day-add" aria-label={t("dash.writeForDay", { day: shortDay(day, locale) })} onClick={() => goTo("escrever", null, { day })}>
                <Plus size={16} aria-hidden="true" />
              </button>
            ) : null}
            {posts.map((item) => (
              <button
                key={item.id}
                type="button"
                className="ap-piece"
                data-type={POST_KIND_ATTR[item.tipo]}
                data-phase={item.fase}
                data-status={statusFor(item)}
                draggable={canWrite && item.fase === "rascunho"}
                aria-label={pieceName(item)}
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/plain", item.id);
                  event.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => setDropDay(null)}
                onClick={() => goTo("escrever", item.id)}
              >
                <StatusIcon status={statusFor(item)} />
                <span className="ap-piece-title">{item.titulo}</span>
              </button>
            ))}
          </div>
        );
      })}
      {Array.from({ length: trailing }, (_, index) => (
        <div key={`fim-${index}`} className="ap-cal-blank" />
      ))}
    </div>
  );
}

export function MonthList({ setup, calendar, postsInMonth }: Props) {
  const { profiles, today, calendarView } = setup;
  const { texts, statusFor, statusLabel, goTo } = calendar;
  const t = useTranslations("app.calendario");
  const locale = useLocale();
  return (
    <div className="oml-col ap-month-list" data-view={calendarView}>
      <h3 className="cx-only-reader">{t("monthList")}</h3>
      {postsInMonth.length ? (
        <ul className="ap-month-items">
          {postsInMonth.map((item) => {
            const status = statusFor(item);
            return (
              <li key={item.id}>
                <button type="button" className="ap-month-item" onClick={() => goTo("escrever", item.id)}>
                  <PostThumb post={item} />
                  <span className="ap-month-main">
                    <span className="ap-month-title">{item.titulo}</span>
                    <span className="ap-month-meta">
                      <span className="ap-month-day" data-today={item.dia === today ? "true" : undefined}>
                        {shortDay(item.dia, locale)}
                      </span>
                      <span>{texts.type[item.tipo]}</span>
                      {item.profileId && profiles.length > 1 ? <span className="ap-month-profile">{t("schedule.profileTag", { name: profiles.find((profile) => profile.id === item.profileId)?.name ?? "" })}</span> : null}
                    </span>
                  </span>
                  <StatusChip status={status} label={statusLabel(status)} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="oml-s">{t("monthListEmpty")}</p>
      )}
    </div>
  );
}

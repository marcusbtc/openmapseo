"use client";

import { useEffect, useRef, type DragEvent, type KeyboardEvent } from "react";

import Link from "@/ui/app/link";
import { useCanWrite } from "@/ui/app/writer";

import { POST_KIND_ATTR, type Post } from "../model";
import { calendarHref, dropPlan, hourOf, HOURS, nudgeTarget, weekOf, type DropPlan, type DropTarget } from "./calendar-views";
import type { PostStatus, ScheduleView } from "../schedule-rules";
import { StatusIcon } from "../status-chip";

type BoardTexts = { allDay: string; dayLink: (label: string) => string; slot: (label: string) => string; empty: string; write: (day: string) => string };

type Props = {
  view: "week" | "day";
  focusDay: string;
  today: string;
  locale: string;
  posts: readonly Post[];
  schedules: Record<string, ScheduleView>;
  statusFor: (post: Post) => PostStatus;
  pieceName: (post: Post) => string;
  texts: BoardTexts;
  onOpen: (id: string) => void;
  onWrite: (day: string) => void;
  onPlan: (post: Post, plan: DropPlan) => void;
};

function hourLabel(hour: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", hour: "numeric", minute: "2-digit" }).format(new Date(Date.UTC(2024, 0, 1, hour)));
}

function dayLabel(day: string, locale: string, long: boolean): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: long ? "long" : "short", day: "numeric", month: long ? "long" : undefined }).format(new Date(Date.UTC(year, month - 1, date)));
}

export function CalendarBoard({ view, focusDay, today, locale, posts, schedules, statusFor, pieceName, texts, onOpen, onWrite, onPlan }: Props) {
  const days = view === "week" ? weekOf(focusDay) : [focusDay];
  const scheduleOf = (post: Post) => schedules[post.id] ?? null;
  const timed = (post: Post) => {
    const schedule = scheduleOf(post);
    return schedule && schedule.localDay === post.dia ? hourOf(schedule.localTime) : null;
  };
  const byId = new Map(posts.map((post) => [post.id, post]));
  const canWrite = useCanWrite();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const board = root.current;
    const scroller = board?.parentElement;
    const morning = board?.querySelector<HTMLElement>('[data-hour="7"]');
    const head = board?.querySelector<HTMLElement>(".ap-board-head");
    if (scroller && morning && scroller.scrollHeight > scroller.clientHeight) scroller.scrollTop = morning.offsetTop - (head?.offsetHeight ?? 0);
  }, [view, focusDay]);

  function land(target: DropTarget) {
    return {
      onDragOver: (event: DragEvent) => event.preventDefault(),
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        const post = byId.get(event.dataTransfer.getData("text/plain"));
        const plan = post ? dropPlan(post, scheduleOf(post), target) : null;
        if (post && plan) onPlan(post, plan);
      },
    };
  }

  function onKey(post: Post) {
    return (event: KeyboardEvent) => {
      if (!event.altKey) return;
      const target = nudgeTarget(post, scheduleOf(post), event.key);
      const plan = target ? dropPlan(post, scheduleOf(post), target) : null;
      if (!plan) return;
      event.preventDefault();
      onPlan(post, plan);
    };
  }

  function piece(post: Post) {
    const schedule = scheduleOf(post);
    const movable = canWrite && (post.fase === "rascunho" || schedule?.state === "scheduled");
    return (
      <button
        key={post.id}
        type="button"
        className="ap-piece"
        data-type={POST_KIND_ATTR[post.tipo]}
        data-phase={post.fase}
        data-status={statusFor(post)}
        draggable={movable}
        aria-label={schedule ? `${pieceName(post)}, ${schedule.localTime}` : pieceName(post)}
        aria-keyshortcuts={movable ? "Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown" : undefined}
        onDragStart={(event) => {
          event.dataTransfer.setData("text/plain", post.id);
          event.dataTransfer.effectAllowed = "move";
        }}
        onKeyDown={movable ? onKey(post) : undefined}
        onClick={() => onOpen(post.id)}
      >
        <StatusIcon status={statusFor(post)} />
        {schedule && schedule.localDay === post.dia ? <span className="oml-mono ap-piece-time">{schedule.localTime}</span> : null}
        <span className="ap-piece-title">{post.titulo}</span>
      </button>
    );
  }

  return (
    <div ref={root} className="ap-board" data-view={view}>
      <div className="ap-board-hours" aria-hidden="true">
        <span className="ap-board-corner" />
        <span className="oml-s ap-board-hour">{texts.allDay}</span>
        {HOURS.map((hour) => (
          <span key={hour} className="oml-s oml-mono ap-board-hour" data-hour={hour}>
            {hourLabel(hour, locale)}
          </span>
        ))}
      </div>
      {days.map((day) => {
        const ofDay = posts.filter((post) => post.dia === day);
        const label = dayLabel(day, locale, view === "day");
        return (
          <section key={day} className="ap-board-day" aria-label={label} data-today={day === today ? "true" : undefined} data-past={day < today ? "true" : undefined}>
            <h3 className="oml-h3 ap-board-head">
              {view === "week" ? (
                <Link href={calendarHref("day", day)} scroll={false} aria-label={texts.dayLink(label)}>
                  {label}
                </Link>
              ) : (
                label
              )}
            </h3>
            <div className="ap-board-slot" data-slot="all-day" data-empty={ofDay.some((post) => timed(post) === null) ? undefined : "true"} aria-label={texts.slot(`${label}, ${texts.allDay}`)} {...land({ day, hour: null })}>
              <span className="oml-s ap-board-label">{texts.allDay}</span>
              {ofDay.filter((post) => timed(post) === null).map(piece)}
              {view === "day" && ofDay.length === 0 ? <span className="oml-s">{texts.empty}</span> : null}
              {view === "day" && ofDay.length === 0 && canWrite && day >= today ? (
                <button type="button" className="oml-btn2 oml-sm ap-board-write" onClick={() => onWrite(day)}>
                  {texts.write(day)}
                </button>
              ) : null}
            </div>
            {HOURS.map((hour) => {
              const inHour = ofDay.filter((post) => timed(post) === hour);
              return (
                <div key={hour} className="ap-board-slot" data-slot="hour" data-empty={inHour.length ? undefined : "true"} aria-label={texts.slot(`${label}, ${hourLabel(hour, locale)}`)} {...land({ day, hour })}>
                  <span className="oml-s oml-mono ap-board-label">{hourLabel(hour, locale)}</span>
                  {inHour.map(piece)}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

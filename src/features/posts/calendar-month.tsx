"use client";

import { useLocale, useTranslations } from "next-intl";
import type { DragEvent } from "react";

import { shortDay, weekdays } from "./calendar-views";
import { gradeDoMes, POST_KIND_ATTR, type Post } from "./model";
import { StatusChip, StatusIcon } from "./status-chip";
import type { CalendarSetup, PostCalendarState } from "./use-post-calendar";

type Props = { setup: CalendarSetup; calendar: PostCalendarState; doMes: Post[] };

export function MonthGrid({ setup, calendar, doMes }: Props) {
  const { mes, hoje } = setup;
  const { statusFor, pieceName, irPara, applyCommand, dropDay, setDropDay } = calendar;
  const t = useTranslations("app.calendario");
  const locale = useLocale();
  const grade = gradeDoMes(mes);
  const trailing = grade ? (7 - ((grade.empty + grade.dias.length) % 7)) % 7 : 0;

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
    <div className="ap-cal-view-grid">
      <div className="ap-cal-grid">
        {weekdays(locale).map((day) => (
          <span key={day} className="oml-s ap-cal-week">
            {day}
          </span>
        ))}
        {grade ? Array.from({ length: grade.empty }, (_, index) => <div key={`vazio-${index}`} className="ap-cal-blank" />) : null}
        {grade?.dias.map((day) => {
          const posts = doMes.filter((item) => item.dia === day);
          return (
            <div
              key={day}
              className="ap-cal-day"
              data-today={day === hoje ? "true" : undefined}
              data-past={day < hoje ? "true" : undefined}
              data-drop-target={dropDay === day ? "true" : undefined}
              {...release(day)}
            >
              <span className="oml-mono ap-cal-num">{Number(day.slice(8))}</span>
              {posts.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="ap-piece"
                  data-type={POST_KIND_ATTR[item.tipo]}
                  data-phase={item.fase}
                  data-status={statusFor(item)}
                  draggable={item.fase === "rascunho"}
                  aria-label={pieceName(item)}
                  onDragStart={(event) => {
                    event.dataTransfer.setData("text/plain", item.id);
                    event.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => setDropDay(null)}
                  onClick={() => irPara("escrever", item.id)}
                >
                  <span className="ap-piece-dot" data-status={statusFor(item)} aria-hidden="true" />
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
      <p className="oml-s">{t("dragHint")}</p>
    </div>
  );
}

export function MonthList({ setup, calendar, doMes }: Props) {
  const { profiles, hoje } = setup;
  const { texts, statusFor, statusLabel, irPara } = calendar;
  const t = useTranslations("app.calendario");
  const locale = useLocale();
  return (
    <div className="oml-col ap-month-list">
      <h3 className="oml-h3">{t("monthList")}</h3>
      {doMes.length ? (
        <ul className="ap-month-items">
          {doMes.map((item) => {
            const status = statusFor(item);
            return (
              <li key={item.id}>
                <button type="button" className="ap-month-item" data-type={POST_KIND_ATTR[item.tipo]} onClick={() => irPara("escrever", item.id)}>
                  <span className="oml-mono ap-month-day" data-today={item.dia === hoje ? "true" : undefined}>
                    {shortDay(item.dia, locale)}
                  </span>
                  <span className="ap-month-main">
                    <span className="ap-month-title">{item.titulo}</span>
                    <span className="ap-month-meta">
                      <span className="ap-type">{texts.tipo[item.tipo]}</span>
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

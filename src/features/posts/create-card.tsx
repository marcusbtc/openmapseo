"use client";

import { CalendarPlus, PenLine, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import type { CalendarSetup, PostCalendarState } from "./use-post-calendar";

type Way = { key: "one" | "month"; icon: LucideIcon; price: number; run: () => void };

export function CreateCard({ setup, calendar, onFill }: { setup: CalendarSetup; calendar: PostCalendarState; onFill: () => void }) {
  const { aiOn, aiPrice } = setup;
  const t = useTranslations("app.calendario.dash");
  const ways: Way[] = [
    { key: "one", icon: PenLine, price: aiPrice, run: () => calendar.irPara("escrever", null, { ai: true }) },
    { key: "month", icon: CalendarPlus, price: aiPrice, run: onFill },
  ];
  return (
    <section className="oml-card" aria-labelledby="pd-create">
      <h2 className="oml-h2" id="pd-create">
        {t("createTitle")}
      </h2>
      {aiOn ? (
        <ul className="pd-ways">
          {ways.map(({ key, icon: Icon, price, run }) => (
            <li key={key}>
              <button type="button" className="pd-way" data-way={key} onClick={run}>
                <span className="pd-way-icon">
                  <Icon size={20} strokeWidth={1.5} aria-hidden="true" />
                </span>
                <span className="pd-way-text">
                  <strong>{t(`create.${key}.title`)}</strong>
                  <span>{t(`create.${key}.text`)}</span>
                  <small>{t("price", { credits: price })}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="oml-p">{t("createOff")}</p>
      )}
    </section>
  );
}

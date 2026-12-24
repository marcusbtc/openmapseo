"use client";

import { CalendarPlus, ImagePlus, PenLine, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import type { CalendarSetup, PostCalendarState } from "./calendar/use-post-calendar";

type Way = { key: "one" | "image" | "month"; icon: LucideIcon; price: number; run: () => void };

export function CreateCard({ setup, calendar, onFill }: { setup: CalendarSetup; calendar: PostCalendarState; onFill: () => void }) {
  const { aiOn, aiPrice, imageAi } = setup;
  const t = useTranslations("app.calendario.dash");
  const ways: Way[] = [
    { key: "one", icon: PenLine, price: aiPrice, run: () => calendar.irPara("escrever", null, { ai: true }) },
    ...(imageAi ? [{ key: "image" as const, icon: ImagePlus, price: aiPrice + imageAi.price, run: () => calendar.irPara("escrever", null, { ai: true, image: true }) }] : []),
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
                  <small>{t(key === "image" ? "imagePrice" : "price", { credits: price })}</small>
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

import { BookOpen, FileText, MapPin, MessageCircleQuestionMark, Megaphone, ShoppingBag, Sparkles, TextSearch, type LucideIcon } from "lucide-react";
import type { getTranslations } from "next-intl/server";

import { readIntent, type Reason } from "./intent";
import type { SavedSearch } from "./store";

export type QuestionsTexts = Awaited<ReturnType<typeof getTranslations<"app.questions">>>;

const REASON_ICON: Record<Reason["kind"], LucideIcon> = {
  words: TextSearch,
  products: ShoppingBag,
  ads: Megaphone,
  places: MapPin,
  direct: BookOpen,
  titles: FileText,
  questions: MessageCircleQuestionMark,
  answer: Sparkles,
};

export function IntentHero({ search: { subject, country, reading, readAt }, day, countryName, t }: { search: SavedSearch; day: Intl.DateTimeFormat; countryName: string; t: QuestionsTexts }) {
  const { intent, reasons } = readIntent(subject, reading);
  return (
    <section className="oml-hero oml-hero-wide" aria-labelledby="qs-intent" data-country={country}>
      <div className="oml-hero-panel">
        <p className="qs-quiet">{t("intentLabel")}</p>
        <h2 className="qs-intent" id="qs-intent">
          {t(`intents.${intent}.title`)}
        </h2>
        <p className="qs-intent-text">{t(`intents.${intent}.text`, { subject })}</p>
        <p className="qs-quiet qs-read-at">{t("readAt", { when: day.format(readAt), country: countryName })}</p>
      </div>
      <div className="qs-why">
        <h3 className="qs-why-title">{t("whyTitle")}</h3>
        <ul className="qs-reasons">
          {reasons.map(({ kind, intent: points, count }) => {
            const Glyph = REASON_ICON[kind];
            return (
              <li key={`${kind}-${points}`}>
                <Glyph size={20} aria-hidden="true" />
                {kind === "words" || kind === "titles" ? t(`reasons.${kind}.${points === "visit" ? "learn" : points}`, { count }) : t(`reasons.${kind}`, { count })}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

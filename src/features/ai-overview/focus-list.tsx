import { Globe, Lightbulb, MessageCircleQuestion, TrendingDown, type LucideIcon } from "lucide-react";

import Link from "@/ui/app/link";

import type { AiTexts } from "./texts";
import { focusOf, type Answer, type Focus, type Tip } from "./visibility";

const ICONS: Record<Focus["kind"], LucideIcon> = { lost: TrendingDown, absent: MessageCircleQuestion, site: Globe, tip: Lightbulb };
const TIP_PLACES: Record<Tip, string> = { prices: "/app/profile", words: "/app/keywords", reviews: "/app/reviews", posts: "/app/posts" };

type Step = { title: string; text: string; href: string; action: string };

function stepOf(focus: Focus, t: AiTexts, names: Intl.ListFormat): Step {
  if (focus.kind === "tip") return { title: t(`tips.${focus.tip}.title`), text: t(`tips.${focus.tip}.text`), href: TIP_PLACES[focus.tip], action: t(`tips.${focus.tip}.action`) };
  if (focus.kind === "site") return { title: t("focus.siteTitle"), text: t("focus.siteText"), href: "/app/site-audit", action: t("focus.siteAction") };
  const rivals = focus.rivals.length ? ` ${t("focus.rivals", { names: names.format(focus.rivals) })}` : "";
  if (focus.kind === "absent") return { title: t("focus.absentTitle", { search: focus.search }), text: `${t("focus.absentText")}${rivals}`, href: "/app/posts", action: t("focus.absentAction") };
  const engines = names.format(focus.engines.map((engine) => t(`enginesShort.${engine}`)));
  return { title: t("focus.lostTitle", { search: focus.search }), text: `${t("focus.lostText", { engines })}${rivals}`, href: "/app/competitors", action: t("focus.lostAction") };
}

export function FocusList({ answers, business, locale, t }: { answers: Answer[]; business: string; locale: string; t: AiTexts }) {
  const names = new Intl.ListFormat(locale, { type: "conjunction" });
  return (
    <section className="oml-card" aria-labelledby="ai-focus">
      <h2 id="ai-focus" className="oml-h2">
        {t("focusTitle")}
      </h2>
      <ul className="ai-focus">
        {focusOf(answers, business).map((focus) => {
          const Icon = ICONS[focus.kind];
          const step = stepOf(focus, t, names);
          return (
            <li key={step.title}>
              <span className="ai-focus-icon" data-kind={focus.kind}>
                <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="ai-focus-text">
                <h3 className="oml-h3">{step.title}</h3>
                <p className="oml-p">{step.text}</p>
                <Link href={step.href} className="ai-focus-link">
                  {step.action}
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

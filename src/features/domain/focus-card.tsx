import { ArrowRight, Link2, Link2Off, MapPinned, ShieldAlert, TrendingDown, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import Link from "@/ui/app/link";

import type { Focus } from "./board";
import type { DomainTexts } from "./texts";

const ICONS: Record<Focus["kind"], LucideIcon> = { gap: Link2, broken: Link2Off, few: MapPinned, lost: TrendingDown, spam: ShieldAlert };
const MAX_SITE_NAMES = 3;

type Step = { title: string; text: string; link?: { href: string; label: string } };

function stepOf(focus: Focus, t: DomainTexts, locale: string): Step {
  switch (focus.kind) {
    case "gap": {
      const names = focus.sites.slice(0, MAX_SITE_NAMES);
      return { title: t("focus.gap", { n: focus.sites.length }), text: t("focusText.gap", { sites: new Intl.ListFormat(locale).format(names), n: names.length }) };
    }
    case "broken":
      return { title: t("focus.broken", { n: focus.count }), text: t("focusText.broken") };
    case "few":
      return { title: t("focus.few"), text: t("focusText.few"), link: { href: "/app/citations", label: t("focusLink.few") } };
    case "lost":
      return { title: t("focus.lost"), text: t("focusText.lost", { lost: focus.lost, gained: focus.gained }), link: { href: "/app/rankings", label: t("focusLink.lost") } };
    case "spam":
      return { title: t("focus.spam"), text: t("focusText.spam", { n: focus.score }) };
  }
}

export function FocusCard({ title, focus, empty, locale, t, children }: { title: string; focus: readonly Focus[]; empty: string; locale: string; t: DomainTexts; children?: ReactNode }) {
  return (
    <section className="oml-card" aria-labelledby="dom-focus">
      <h2 id="dom-focus" className="oml-h2">
        {title}
      </h2>
      {focus.length ? (
        <ul className="dom-focus">
          {focus.map((item) => {
            const Icon = ICONS[item.kind];
            const step = stepOf(item, t, locale);
            return (
              <li key={item.kind}>
                <span className="dom-focus-icon" data-kind={item.kind}>
                  <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div className="dom-focus-text">
                  <h3 className="oml-h3">{step.title}</h3>
                  <p className="oml-p">{step.text}</p>
                  {step.link ? (
                    <Link className="dom-link" href={step.link.href}>
                      {step.link.label} <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
                    </Link>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="oml-p">{empty}</p>
      )}
      {children ? <div className="dom-card-end">{children}</div> : null}
    </section>
  );
}

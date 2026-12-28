import { CircleCheck, Clock, PauseCircle, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import Link from "@/ui/app/link";

import type { Pace, Pulse } from "./pulse";
import { WRITE_POST, type PostTexts } from "./texts";
import { GhostStrip, WeekStrip } from "./week-strip";

const PACE_ICONS: Record<Exclude<Pace, "none">, LucideIcon> = { onPace: CircleCheck, late: Clock, quiet: PauseCircle };

function PaceLine({ pace, t }: { pace: Pace; t: PostTexts }) {
  if (pace === "none") return null;
  const Icon = PACE_ICONS[pace];
  return (
    <p className="pa-pace" data-pace={pace}>
      <Icon size={16} strokeWidth={2} aria-hidden="true" />
      {t(`pace.${pace}`)}
    </p>
  );
}

function Score({ pulse, total, t }: { pulse: Pulse; total: number; t: PostTexts }) {
  const { sinceLast } = pulse;
  const [score, text] = sinceLast === null ? [String(total), t("scorePosts", { n: total })] : sinceLast === 0 ? [t("scoreToday"), t("scoreTodayText")] : [String(sinceLast), t("scoreDays", { n: sinceLast })];
  return (
    <>
      <p className="pa-score">{score}</p>
      <h2 className="pa-score-text" id="pa-pulse">
        {text}
      </h2>
    </>
  );
}

function Facts({ pulse, nextScheduled, t }: { pulse: Pulse; nextScheduled: string | null; t: PostTexts }) {
  const { photos, buttons } = pulse;
  const facts: Array<[string, string | number]> = [[t("factRecent"), pulse.recent]];
  if (pulse.averageGap !== null) facts.push([t("factGap"), t("days", { n: pulse.averageGap })]);
  if (photos.of) facts.push([t("factPhotos"), t("partOf", { part: photos.of - photos.missing, of: photos.of })], [t("factButtons"), t("partOf", { part: buttons.of - buttons.missing, of: buttons.of })]);
  if (nextScheduled) facts.push([t("factNext"), nextScheduled]);
  return (
    <dl className="pa-facts">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type PulseHeroProps = { name: string; pulse: Pulse; total: number; nextScheduled: string | null; locale: string; t: PostTexts; source: ReactNode };

export function PulseHero({ name, pulse, total, nextScheduled, locale, t, source }: PulseHeroProps) {
  return (
    <section className="oml-hero pa-hero" aria-labelledby="pa-pulse">
      <div className="oml-hero-panel">
        <p className="pa-name">{name}</p>
        <Score pulse={pulse} total={total} t={t} />
        <PaceLine pace={pulse.pace} t={t} />
        <div className="pa-panel-end">
          <Link className="oml-btn" href={WRITE_POST}>
            {t("write")}
          </Link>
          {source}
        </div>
      </div>
      <div className="pa-side">
        {pulse.pace === "none" ? null : <Facts pulse={pulse} nextScheduled={nextScheduled} t={t} />}
        <WeekStrip pulse={pulse} locale={locale} t={t} />
      </div>
    </section>
  );
}

export function UnreadHero({ name, title, text, stripTitle, stripText, children }: { name: string; title: string; text: string; stripTitle: string; stripText: string; children: ReactNode }) {
  return (
    <section className="oml-hero pa-hero" aria-labelledby="pa-unread">
      <div className="oml-hero-panel">
        <p className="pa-name">{name}</p>
        <h2 className="pa-unread-title" id="pa-unread">
          {title}
        </h2>
        <p className="pa-unread-text">{text}</p>
        <div className="pa-panel-end">{children}</div>
      </div>
      <div className="pa-side">
        <GhostStrip title={stripTitle} text={stripText} />
      </div>
    </section>
  );
}

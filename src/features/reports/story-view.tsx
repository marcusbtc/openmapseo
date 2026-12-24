import { Activity, ArrowDown, ArrowUp, Check, Eye, Star, Users, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";

import { rankBand, type RankBand } from "@/features/grid/model";
import type { MapPin } from "@/features/home/dashboard-model";
import { stepsFrom, streetMap } from "@/features/home/street-map";

import type { Translate } from "./copy";
import type { ReportPin } from "./report-data";
import type { Change, DetailGroup, FigureId, ReportStory, SearchMap, SearchPlace, Step } from "./report-story";
import { StoryMap, type StoryPlaceView, type StoryReadingView } from "./story-map";

const ICONS: Record<FigureId, LucideIcon> = { contacts: Users, views: Eye, rating: Star, health: Activity };
const LOWEST_BAR = 0.03;

export function ChangeLine({ change, t }: { change: Change; t: Translate }) {
  const Arrow = change.direction === "up" ? ArrowUp : change.direction === "down" ? ArrowDown : null;
  return (
    <span className="cr-change" data-direction={change.direction}>
      {Arrow ? <Arrow size={14} strokeWidth={2} aria-hidden="true" /> : null}
      {change.direction === "same" ? null : <span className="rp-reader-only">{t(change.direction === "up" ? "ui.up" : "ui.down")} </span>}
      {change.text}
    </span>
  );
}

function StoryFigures({ story, t }: { story: ReportStory; t: Translate }) {
  if (!story.figures.length) return null;
  return (
    <dl className="cr-figures" aria-label={t("ui.summary")}>
      {story.figures.map(({ id, label, value, change, note }) => {
        const Icon = ICONS[id];
        return (
          <div key={id} className="cr-card cr-figure">
            <dt>
              <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
              {label}
            </dt>
            <dd className="cr-figure-value">{value}</dd>
            {change ? (
              <dd>
                <ChangeLine change={change} t={t} />
              </dd>
            ) : null}
            <dd className="cr-quiet">{note}</dd>
          </div>
        );
      })}
    </dl>
  );
}

function readingOf(pins: readonly ReportPin[], percent: number, note: string, direction: StoryReadingView["direction"]): StoryReadingView {
  const drawn: MapPin[] = pins.map(([row, column, rank]) => ({ row, column, rank, band: rankBand(rank) }));
  const bands: Record<RankBand, number> = { topo: 0, meio: 0, fundo: 0, fora: 0 };
  for (const pin of drawn) bands[pin.band] += 1;
  return { percent: `${percent}%`, pins: drawn, bands, note, direction };
}

function placeView(search: SearchPlace, map: SearchMap | undefined, client: string, t: Translate, day: (iso: string) => string): StoryPlaceView {
  const percent = `${search.percent}%`;
  if (!map) return { keyword: search.keyword, percent, map: null };
  const { center, business, spacing, pins } = map.area;
  return {
    keyword: search.keyword,
    percent,
    map: {
      keyword: map.keyword,
      aria: t("ui.mapAria", { client, keyword: map.keyword }),
      stage: center ? { size: map.size, street: streetMap(center, spacing, map.size), home: business ? stepsFrom(center, business, spacing) : { x: 0, y: 0 } } : { size: map.size, street: null, home: { x: 0, y: 0 } },
      now: readingOf(pins, map.percent, map.before === null ? t("readOn", { date: day(map.readAt) }) : map.change.text, map.change.direction),
      before: map.beforePins && map.before !== null && map.beforeAt ? readingOf(map.beforePins, map.before, t("readOn", { date: day(map.beforeAt) }), "same") : null,
    },
  };
}

function StoryPlaces({ story, client, t, day }: { story: ReportStory; client: string; t: Translate; day: (iso: string) => string }) {
  if (story.maps.length) {
    const texts = { title: t("ui.mapTitle"), sentence: t("ui.mapSentence"), pick: t("ui.searchLabel"), before: t("ui.before"), now: t("ui.now"), band: { topo: t("ui.band.top"), meio: t("ui.band.middle"), fundo: t("ui.band.bottom"), fora: t("ui.band.outside") } };
    return (
      <StoryMap
        places={story.searches.map((search) =>
          placeView(
            search,
            story.maps.find((map) => map.keyword === search.keyword),
            client,
            t,
            day,
          ),
        )}
        texts={texts}
      />
    );
  }
  if (!story.searches.length) return null;
  return (
    <section className="cr-card" aria-labelledby="cr-places">
      <h2 id="cr-places" className="cr-title">
        {t("ui.searchesTitle")}
      </h2>
      <p className="cr-quiet">{t("ui.searchesNote")}</p>
      <ul className="cr-places">
        {story.searches.map((search) => (
          <li key={search.keyword}>
            <span>{search.keyword}</span>
            <span className="cr-track" aria-hidden="true">
              <i style={{ width: `${search.percent}%` }} />
            </span>
            <b>{search.percent}%</b>
            <ChangeLine change={search.change} t={t} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function StoryContacts({ contacts, t }: { contacts: NonNullable<ReportStory["contacts"]>; t: Translate }) {
  const highest = Math.max(1, ...contacts.months.map((month) => month.value));
  const most = Math.max(1, ...contacts.parts.map((part) => part.value));
  return (
    <section className="cr-card cr-contacts" aria-labelledby="cr-contacts">
      <div>
        <h2 id="cr-contacts" className="cr-title">
          {t("ui.contactsTitle")}
        </h2>
        <dl className="cr-parts">
          {contacts.parts.map((part) => (
            <div key={part.id}>
              <dt>{part.label}</dt>
              <dd>{part.text}</dd>
              <dd className="cr-track" aria-hidden="true">
                <i style={{ width: `${(part.value / most) * 100}%` }} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
      {contacts.months.length > 1 ? (
        <div>
          <p className="cr-quiet">{t("ui.contactsNote")}</p>
          <ol className="cr-months">
            {contacts.months.map((month) => (
              <li key={month.label} data-current={month.current ? "" : undefined}>
                <span className="cr-month">
                  <b>{month.text}</b>
                  <i aria-hidden="true" style={{ "--share": Math.max(LOWEST_BAR, month.value / highest) } as CSSProperties} />
                </span>
                <span>{month.label}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}

function StoryDone({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <section className="cr-card" aria-labelledby="cr-done">
      <h2 id="cr-done" className="cr-title">
        {title}
      </h2>
      <ul className="cr-list">
        {items.map((item) => (
          <li key={item}>
            <span className="cr-tick" aria-hidden="true">
              <Check size={14} strokeWidth={2.25} />
            </span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function StoryNext({ title, steps }: { title: string; steps: readonly Step[] }) {
  return (
    <section className="cr-card" aria-labelledby="cr-next">
      <h2 id="cr-next" className="cr-title">
        {title}
      </h2>
      <ol className="cr-list">
        {steps.map((step, index) => (
          <li key={step.title}>
            <span className="cr-number" aria-hidden="true">
              {index + 1}
            </span>
            <span>
              {step.detail ? <b>{step.title}</b> : step.title}
              {step.detail ? <span className="cr-quiet">{step.detail}</span> : null}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function StoryDetails({ title, groups }: { title: string; groups: readonly DetailGroup[] }) {
  return (
    <details className="cr-details">
      <summary>{title}</summary>
      <div className="cr-groups">
        {groups.map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            {group.lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </section>
        ))}
      </div>
    </details>
  );
}

export function StoryView({ story, client, t, day }: { story: ReportStory; client: string; t: Translate; day: (iso: string) => string }) {
  return (
    <>
      <StoryPlaces story={story} client={client} t={t} day={day} />
      <StoryFigures story={story} t={t} />
      {story.contacts ? <StoryContacts contacts={story.contacts} t={t} /> : null}
      {story.done.length || story.next.length ? (
        <div className="cr-pair">
          {story.done.length ? <StoryDone title={t("ui.doneTitle", { month: story.month })} items={story.done} /> : null}
          {story.next.length ? <StoryNext title={t("ui.nextTitle", { month: story.nextMonth })} steps={story.next} /> : null}
        </div>
      ) : null}
      {story.details.length ? <StoryDetails title={t("ui.moreTitle")} groups={story.details} /> : null}
    </>
  );
}

"use client";

import { ArrowRight, Bell, CalendarDays, LayoutGrid, MapPin, Star } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

export type AlertGroup = "reviews" | "listing" | "rankings" | "posts";

export type AlertItemView = {
  id: string;
  group: AlertGroup;
  severity: "critical" | "high" | "info";
  severityLabel: string | null;
  kindLabel: string | null;
  title: string;
  quote: string | null;
  changes: Array<{ field: string; before: string; after: string }>;
  day: string;
  time: string;
  delivery: string | null;
  sendError: string | null;
  read: boolean;
  link: { href: string; label: string } | null;
};

const GROUP_ICONS = { reviews: Star, listing: MapPin, rankings: LayoutGrid, posts: CalendarDays } as const;
const GROUPS = ["reviews", "listing", "rankings", "posts"] as const;
type Filter = "all" | "unread" | AlertGroup;

const matches = (item: AlertItemView, filter: Filter) => filter === "all" || (filter === "unread" ? !item.read : item.group === filter);

function byDay(items: AlertItemView[]): Array<{ day: string; items: AlertItemView[] }> {
  const days: Array<{ day: string; items: AlertItemView[] }> = [];
  for (const item of items) {
    const last = days.at(-1);
    if (last?.day === item.day) last.items.push(item);
    else days.push({ day: item.day, items: [item] });
  }
  return days;
}

function AlertRow({ item }: { item: AlertItemView }) {
  const Icon = GROUP_ICONS[item.group];
  return (
    <li className="al-item" data-severity={item.severity} data-read={item.read ? "yes" : "no"}>
      <span className="al-icon" aria-hidden="true">
        <Icon size={16} strokeWidth={1.8} />
      </span>
      <div className="al-text">
        <p className="al-meta oml-s">
          {item.severityLabel ? <span className="al-severity">{item.severityLabel}</span> : null}
          {item.kindLabel ? <span>{item.kindLabel}</span> : null}
          <span>{item.time}</span>
        </p>
        <h4 className="al-title">{item.title}</h4>
        {item.quote ? <p className="oml-p al-quote hang-quote">“{item.quote}”</p> : null}
        {item.changes.length ? (
          <dl className="al-changes">
            {item.changes.map((change) => (
              <div key={change.field}>
                <dt>{change.field}</dt>
                <dd>
                  <del>{change.before}</del>
                  <ArrowRight size={13} strokeWidth={1.8} aria-hidden="true" />
                  <ins>{change.after}</ins>
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        <p className="al-foot oml-s">
          {item.link ? (
            <Link href={item.link.href} className="al-open">
              {item.link.label}
            </Link>
          ) : null}
          {item.delivery ? <span>{item.delivery}</span> : null}
          {item.sendError ? <span className="oml-bad">{item.sendError}</span> : null}
        </p>
      </div>
    </li>
  );
}

export function AlertsList({ items, action }: { items: AlertItemView[]; action?: ReactNode }) {
  const t = useTranslations("app.alerts");
  const [filter, setFilter] = useState<Filter>("all");
  const unread = items.filter((item) => !item.read).length;
  const filters: Filter[] = ["all", ...(unread ? (["unread"] as const) : []), ...GROUPS.filter((group) => items.some((item) => item.group === group))];
  const active = filters.includes(filter) ? filter : "all";
  const visible = items.filter((item) => matches(item, active));

  return (
    <section className="oml-card" aria-labelledby="al-list">
      <div className="oml-row oml-sp">
        <h2 id="al-list" className="oml-h2">
          {t("listTitle")}
        </h2>
        {action}
      </div>
      {items.length === 0 ? (
        <div className="al-quiet">
          <span className="al-icon" aria-hidden="true">
            <Bell size={16} strokeWidth={1.8} />
          </span>
          <p className="oml-p">{t("empty")}</p>
        </div>
      ) : (
        <>
          {filters.length > 2 ? (
            <div className="oml-seg al-filter" role="group" aria-label={t("filterLabel")}>
              {filters.map((option) => (
                <button key={option} type="button" aria-pressed={active === option} onClick={() => setFilter(option)}>
                  {t(`filter.${option}`)}
                  <span className="al-count">{items.filter((item) => matches(item, option)).length}</span>
                </button>
              ))}
            </div>
          ) : null}
          {byDay(visible).map((group) => (
            <div key={group.day}>
              <h3 className="al-day-name">{group.day}</h3>
              <ul className="st-list">
                {group.items.map((item) => (
                  <AlertRow key={item.id} item={item} />
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

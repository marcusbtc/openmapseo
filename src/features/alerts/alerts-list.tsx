"use client";

import { Bell } from "lucide-react";
import { useState, type ReactNode } from "react";

export type AlertItemView = {
  id: string;
  severity: "critical" | "high" | "info";
  severityLabel: string;
  kindLabel: string | null;
  title: string;
  quote: string | null;
  meta: string;
  sendError: string | null;
  read: boolean;
};

export function AlertsList({
  items,
  unreadCount,
  listTitle,
  unreadBadge,
  filterAll,
  filterUnread,
  emptyLabel,
  action,
}: {
  items: AlertItemView[];
  unreadCount: number;
  listTitle: string;
  unreadBadge: string | null;
  filterAll: string;
  filterUnread: string;
  emptyLabel: string;
  action?: ReactNode;
}) {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const active = unreadCount > 0 ? filter : "all";
  const visible = active === "unread" ? items.filter((item) => !item.read) : items;

  return (
    <section className="oml-card" aria-labelledby="al-lista">
      <div className="oml-row oml-sp al-list-head">
        <div className="oml-row al-list-title-wrap">
          <h2 id="al-lista" className="oml-h2 oml-section-title">
            <span className="oml-section-icon" aria-hidden="true">
              <Bell size={15} strokeWidth={1.8} />
            </span>
            <span>
              {listTitle} {unreadBadge ? <span className="oml-tag al-unread-badge">{unreadBadge}</span> : null}
            </span>
          </h2>
          {unreadCount > 0 ? (
            <div className="oml-seg al-filter" role="group" aria-label={listTitle}>
              <button type="button" aria-pressed={active === "all"} onClick={() => setFilter("all")}>
                {filterAll}
              </button>
              <button type="button" aria-pressed={active === "unread"} onClick={() => setFilter("unread")}>
                {filterUnread}
              </button>
            </div>
          ) : null}
        </div>
        {action}
      </div>
      {items.length === 0 ? (
        <div className="al-quiet">
          <span className="al-quiet-icon" aria-hidden="true">
            <Bell size={16} strokeWidth={1.8} />
          </span>
          <p className="oml-s">{emptyLabel}</p>
        </div>
      ) : (
        <ul className="st-list">
          {visible.map((a) => (
            <li key={a.id} className="oml-li al-item" data-severity={a.severity} data-read={a.read ? "yes" : "no"}>
              <span className="al-dot-slot" aria-hidden="true">
                {!a.read ? <span className="al-dot" /> : null}
              </span>
              <span className="oml-col al-text">
                <span className="oml-row al-badges">
                  <span className="oml-tag al-severity">{a.severityLabel}</span>
                  {a.kindLabel ? <span className="oml-s">{a.kindLabel}</span> : null}
                </span>
                <span className="al-title">{a.title}</span>
                {a.quote ? <span className="oml-s al-quote hang-quote">“{a.quote}”</span> : null}
                <span className="oml-hint">
                  {a.meta}
                  {a.sendError ? <span className="oml-bad"> · {a.sendError}</span> : null}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

"use client";

import { MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import { Avatar } from "@/features/shell/account-menu";
import Link from "@/ui/app/link";

import { accessMap, type AccessMap } from "./access-map";
import { firstName, type ClientView, type MemberView } from "./view";

const STACK = 3;

function Lines({ map, rows, active }: { map: AccessMap; rows: number; active: number | null }) {
  const y = (index: number, total: number) => ((index + 0.5) / total) * 100;
  return (
    <svg className="team-map-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {map.links.map((link) => {
        const start = y(link.from, rows);
        const end = y(link.to, map.clients.length);
        return <path key={`${link.from}-${link.to}`} d={`M0 ${start}C50 ${start} 50 ${end} 100 ${end}`} data-role={link.role} data-dim={active !== null && active !== link.from ? "" : undefined} />;
      })}
    </svg>
  );
}

function Person({ row, onActive, onOpen, children }: { row: number; onActive: (row: number | null) => void; onOpen?: () => void; children: ReactNode }) {
  const watch = { onMouseEnter: () => onActive(row), onMouseLeave: () => onActive(null) };
  if (!onOpen) {
    return (
      <div className="team-node" {...watch}>
        {children}
      </div>
    );
  }
  return (
    <button type="button" className="team-node" onClick={onOpen} onFocus={() => onActive(row)} onBlur={() => onActive(null)} {...watch}>
      {children}
    </button>
  );
}

export function AccessMapView({ members, clients, onOpen }: { members: MemberView[]; clients: ClientView[]; onOpen: (id: string) => void }) {
  const t = useTranslations("app.equipe");
  const [active, setActive] = useState<number | null>(null);
  if (!clients.length) {
    return (
      <div className="oml-empty team-no-clients" data-align="center">
        <MapPin size={22} strokeWidth={1.75} aria-hidden="true" />
        <p className="oml-p">{t("clientsNone")}</p>
        <Link className="oml-btn" href="/app/connections">
          {t("openConnections")}
        </Link>
      </div>
    );
  }
  const map = accessMap(members, clients);
  const offset = map.seesAll.length ? 1 : 0;
  const rows = map.people.length + offset;
  const reached = active === null ? null : new Set(map.links.filter((link) => link.from === active).map((link) => link.to));
  const hidden = [map.hiddenPeople ? t("mapMorePeople", { n: map.hiddenPeople }) : null, map.hiddenClients ? t("mapMoreClients", { n: map.hiddenClients }) : null].filter(Boolean);
  return (
    <div className="team-map-wrap">
      <div className="team-map">
        <ul aria-label={t("mapPeople")}>
          {map.seesAll.length ? (
            <li>
              <Person row={0} onActive={setActive}>
                <span className="team-stack">
                  {map.seesAll.slice(0, STACK).map((m) => (
                    <Avatar key={m.id} u={{ name: m.name, email: "", photo: m.photo }} size={32} />
                  ))}
                </span>
                <span className="team-node-text">
                  <strong>{map.seesAll.length > STACK ? t("mapSeesAllMany", { n: map.seesAll.length }) : map.seesAll.map((m) => firstName(m.name)).join(", ")}</strong>
                  <span>{t("clientsAllShort")}</span>
                </span>
              </Person>
            </li>
          ) : null}
          {map.people.map((person, index) => (
            <li key={person.id} data-role={person.role}>
              <Person row={index + offset} onActive={setActive} onOpen={() => onOpen(person.id)}>
                <Avatar u={{ name: person.name, email: "", photo: person.photo }} size={32} />
                <span className="team-node-text">
                  <strong>{firstName(person.name)}</strong>
                  <span>{t("clientsCount", { n: person.total })}</span>
                </span>
              </Person>
            </li>
          ))}
        </ul>
        <Lines map={map} rows={rows} active={active} />
        <ul aria-label={t("mapClients")}>
          {map.clients.map((client, index) => (
            <li key={client.id} data-dim={reached && !reached.has(index) ? "" : undefined}>
              <span className="team-place">
                <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
                <span className="team-node-text">
                  <strong>{client.name}</strong>
                  {client.city ? <span>{client.city}</span> : null}
                </span>
                {client.seenBy.length ? <span className="cx-only-reader">{t("mapSeenBy", { names: client.seenBy.join(", ") })}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {hidden.length ? <p className="team-map-more">{hidden.join(" · ")}</p> : null}
    </div>
  );
}

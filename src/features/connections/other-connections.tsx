import { Bell, Bot, Sheet, type LucideIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";

import { listActiveKeys } from "@/features/account-api/keys";
import { feedStatus } from "@/features/data-feed/token";
import { relativeTime } from "@/features/home/relative-time";
import { activeAgents } from "@/features/mcp-auth/store";
import { nowMs } from "@/platform/app-context";
import { db } from "@/platform/db/db";

type Tool = { key: "agents" | "sheets" | "alerts"; href: string; Icon: LucideIcon; state: string | null };

function latest(dates: ReadonlyArray<Date | null>): Date | null {
  return dates.reduce((last, date) => (date && (!last || date > last) ? date : last), null);
}

export async function OtherConnections({ accountId }: { accountId: string }) {
  const [t, locale, agents, keys, feed, channels] = await Promise.all([
    getTranslations("app.telas.connectionsPanel"),
    getLocale(),
    activeAgents(accountId),
    listActiveKeys(accountId),
    feedStatus(accountId),
    db.webhookEndpoint.count({ where: { accountId, active: true } }),
  ]);
  const ago = relativeTime(locale, new Date(nowMs()));
  const withUse = (text: string, used: Date | null) => (used ? `${text} · ${t("lastUse", { when: ago(used) })}` : text);
  const access = [agents.length ? t("agentCount", { n: agents.length }) : null, keys.length ? t("keyCount", { n: keys.length }) : null].filter(Boolean).join(", ");
  const tools: Tool[] = [
    { key: "agents", href: "/app/connections?tab=api", Icon: Bot, state: access ? withUse(access, latest([...agents, ...keys].map((item) => item.lastUsedAt))) : null },
    { key: "sheets", href: "/app/connections?tab=api#data-feed-title", Icon: Sheet, state: feed.active ? withUse(t("sheetsOn"), feed.active.lastUsedAt) : null },
    { key: "alerts", href: "/app/alerts/webhooks", Icon: Bell, state: channels ? t("channelCount", { n: channels }) : null },
  ];
  return (
    <section className="oml-col" aria-labelledby="cn-others">
      <h2 className="oml-h2" id="cn-others">
        {t("othersTitle")}
      </h2>
      <ul className="cn-links">
        {tools.map(({ key, href, Icon, state }) => (
          <li key={key}>
            <Link className="oml-card oml-compact cn-link" href={href} data-connection={key}>
              <span className="oml-tile-icon" aria-hidden="true">
                <Icon size={16} strokeWidth={1.75} />
              </span>
              <strong className="oml-h3">{t(`tool.${key}.title`)}</strong>
              <span className="oml-s">{t(`tool.${key}.body`)}</span>
              <span className="cn-link-state" data-state={state ? "on" : "off"}>
                {state ?? t("notConnectedYet")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

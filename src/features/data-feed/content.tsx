import { getLocale } from "next-intl/server";

import { auth } from "@/platform/auth/auth";
import { publicUrl } from "@/platform/config";
import { dateFormatter } from "@/platform/i18n/dates";

import { DataFeedPanel } from "./panel";
import { FEED_TABLES } from "./tables";
import { feedStatus } from "./token";

import "./data-feed.css";

export async function DataFeedContent({ accountId }: { accountId: string | null }) {
  if (!accountId) return null;
  const [status, session, base, locale] = await Promise.all([feedStatus(accountId), auth(), publicUrl(), getLocale()]);
  const role = session?.user?.role;
  const when = dateFormatter(locale, { dateStyle: "medium", timeStyle: "short" });
  const active = status.active;
  return (
    <DataFeedPanel
      canEdit={role === "CLIENT_ADMIN" || role === "SUPER_ADMIN"}
      base={base.replace(/\/$/, "")}
      tables={FEED_TABLES}
      active={active ? { prefix: active.prefix, createdAt: active.createdAt.toISOString(), lastUsedAt: active.lastUsedAt?.toISOString() ?? null } : null}
      dates={{ created: active ? when.format(active.createdAt) : null, lastUsed: active?.lastUsedAt ? when.format(active.lastUsedAt) : null }}
    />
  );
}

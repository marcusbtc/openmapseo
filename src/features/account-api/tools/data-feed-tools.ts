import "server-only";

import { z } from "zod";

import { FEED_IP_PER_HOUR, FEED_PER_HOUR } from "@/features/data-feed/serve";
import { FEED_TABLES, feedJson, feedRows } from "@/features/data-feed/tables";
import { feedStatus, revokeFeedToken } from "@/features/data-feed/token";
import { publicUrl } from "@/platform/config";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { isoDate } from "@/features/account-api/shared";

const getDataFeed = defineAction({
  name: "get_data_feed",
  description: `The account's read-only data feed for Google Sheets and Looker Studio: whether a token is active, and the link of each table (CSV or JSON). The token itself is shown once, when an owner or manager creates it in the app under Connections, API and MCP. Feed links allow ${FEED_PER_HOUR} requests an hour per token and ${FEED_IP_PER_HOUR} per IP address.`,
  scope: "read",
  method: "GET",
  path: "/data-feed",
  input: z.object({}),
  output: z.object({
    active: z.boolean(),
    prefix: z.string().nullable().describe("First characters of the active token."),
    createdAt: isoDate.nullable(),
    lastUsedAt: isoDate.nullable(),
    tables: z.array(z.object({ table: z.enum(FEED_TABLES), csv: z.string().describe("Link with TOKEN where the token goes."), json: z.string() })),
  }),
  async run({ accountId }) {
    const [status, base] = await Promise.all([feedStatus(accountId), publicUrl()]);
    const root = base.replace(/\/$/, "");
    return {
      active: Boolean(status.active),
      prefix: status.active?.prefix ?? null,
      createdAt: status.active?.createdAt.toISOString() ?? null,
      lastUsedAt: status.active?.lastUsedAt?.toISOString() ?? null,
      tables: FEED_TABLES.map((table) => ({ table, csv: `${root}/api/feed/${table}.csv?token=TOKEN`, json: `${root}/api/feed/${table}.json?token=TOKEN` })),
    };
  },
});

const revokeDataFeedToken = defineAction({
  name: "revoke_data_feed_token",
  description: "Revoke the account's data feed token. Every Google Sheets or Looker Studio link that uses it stops working at once and answers 401. A new token is created in the app.",
  scope: "write",
  method: "POST",
  path: "/data-feed/revoke",
  destructive: true,
  input: z.object({}),
  output: z.object({ revoked: z.boolean().describe("false when no token was active.") }),
  async run({ accountId }) {
    return { revoked: await revokeFeedToken(accountId) };
  },
});

const getDataFeedTable = defineAction({
  name: "get_data_feed_table",
  description: "One table of the data feed as rows, the same data the feed links return: grids (ARP, ATRP and SoLV per run and keyword), campaign-runs, reviews-daily, insights-daily, health or credits. Dates are UTC; about 400 days back.",
  scope: "read",
  method: "GET",
  path: "/data-feed/{table}",
  input: z.object({ table: z.enum(FEED_TABLES) }),
  output: z.object({ table: z.enum(FEED_TABLES), columns: z.array(z.string()), rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))) }),
  async run({ accountId }, args) {
    const table = args.table as (typeof FEED_TABLES)[number];
    const data = feedJson(table, await feedRows(accountId, table));
    return { table: data.table, columns: [...data.columns], rows: data.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === undefined ? null : v]))) };
  },
});

export const DATA_FEED_ACTIONS: AccountAction[] = [getDataFeed, revokeDataFeedToken, getDataFeedTable];

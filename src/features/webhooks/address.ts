import { checkOutsideUrl } from "@/platform/outside/address";

import type { WebhookKind } from "./events";

export type UrlProblem = "url" | "https" | "private" | "slack" | "discord" | "dns";
export type UrlCheck = { ok: true; url: URL } | { ok: false; code: UrlProblem };

const SLACK = /^https:\/\/hooks\.slack\.com\/services\/[\w/-]+$/;
const DISCORD = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;

export function checkUrl(raw: string, options: { production: boolean; kind?: WebhookKind }): UrlCheck {
  const checked = checkOutsideUrl(raw, { anyPort: !options.production });
  if (!checked.ok) return checked;
  const { url } = checked;
  if (url.protocol !== "https:" && options.production) return { ok: false, code: "https" };
  if (options.kind === "slack" && !SLACK.test(url.href)) return { ok: false, code: "slack" };
  if (options.kind === "discord" && !DISCORD.test(url.href)) return { ok: false, code: "discord" };
  return checked;
}

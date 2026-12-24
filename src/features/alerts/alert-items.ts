import type { getTranslations } from "next-intl/server";

import type { AlertGroup, AlertItemView } from "@/features/alerts/alerts-list";
import { NO_CREDITS } from "@/features/alerts/email-charge";
import type { AlertView } from "@/features/alerts/service";
import { withBusiness } from "@/features/businesses/address";
import type { Translate } from "@/platform/i18n/translator";

type AlertTexts = Awaited<ReturnType<typeof getTranslations<"app.alerts">>>;
type Formats = { day: Intl.DateTimeFormat; time: Intl.DateTimeFormat };
type Destination = { group: AlertGroup; path: string; action: "review" | "profile" | "rank" | "campaign" | "post" | "protection" };

const SEVERITIES = ["critico", "alto", "info"] as const;
const SEVERITY_ATTR: Record<(typeof SEVERITIES)[number], AlertItemView["severity"]> = { critico: "critical", alto: "high", info: "info" };
const DESTINATIONS = {
  avaliacao_negativa: { group: "reviews", path: "/app/reviews/queue", action: "review" },
  avaliacao_nova: { group: "reviews", path: "/app/reviews/queue", action: "review" },
  ficha: { group: "listing", path: "/app/profile", action: "profile" },
  suspensao: { group: "listing", path: "/app/profile", action: "profile" },
  recuperado: { group: "listing", path: "/app/profile", action: "profile" },
  protection: { group: "listing", path: "/app/profile-protection", action: "protection" },
  posicao: { group: "rankings", path: "/app/grid", action: "rank" },
  campaign_balance: { group: "rankings", path: "/app/grid/scheduled", action: "campaign" },
  post_failed: { group: "posts", path: "/app/posts", action: "post" },
} as const satisfies Record<string, Destination>;

type KnownKind = keyof typeof DESTINATIONS;
type StoredChange = { field: string; before: string | null; after: string | null };

const severityOf = (value: string) => ((SEVERITIES as readonly string[]).includes(value) ? (value as (typeof SEVERITIES)[number]) : "info");
const kindOf = (value: string): KnownKind | null => (Object.hasOwn(DESTINATIONS, value) ? (value as KnownKind) : null);
const isChange = (value: unknown): value is StoredChange => typeof value === "object" && value !== null && typeof (value as StoredChange).field === "string";

function changesOf(detail: Record<string, unknown>, field: Translate): AlertItemView["changes"] {
  if (!Array.isArray(detail.changes)) return [];
  return detail.changes.filter(isChange).map((change) => ({ field: field(`field.${change.field}`), before: change.before || field("empty"), after: change.after || field("empty") }));
}

function deliveryOf(alert: AlertView, t: AlertTexts): Pick<AlertItemView, "delivery" | "sendError"> {
  const errors = alert.sendError?.split(" | ") ?? [];
  const other = errors.filter((error) => error !== NO_CREDITS).join(" ");
  const unpaid = errors.includes(NO_CREDITS) ? t(alert.sentVia.length ? "someUnpaid" : "unpaid") : "";
  return { delivery: alert.sentVia.length ? t("sentByEmail") : null, sendError: [unpaid, other].filter(Boolean).join(" ") || null };
}

export function alertItems(alerts: AlertView[], t: AlertTexts, field: Translate, formats: Formats, openBusinesses: ReadonlySet<string>): AlertItemView[] {
  return alerts.map((alert) => {
    const severity = severityOf(alert.severity);
    const kind = kindOf(alert.kind);
    const destination = kind ? DESTINATIONS[kind] : null;
    const reachable = !alert.profileId || openBusinesses.has(alert.profileId);
    const at = new Date(alert.createdAt);
    return {
      id: alert.id,
      group: destination?.group ?? "listing",
      severity: SEVERITY_ATTR[severity],
      severityLabel: severity === "info" ? null : t(`severity.${severity}`),
      kindLabel: kind ? t(`kind.${kind}`) : null,
      title: alert.title,
      quote: typeof alert.detail.text === "string" && alert.detail.text ? alert.detail.text : null,
      changes: changesOf(alert.detail, field),
      day: formats.day.format(at),
      time: formats.time.format(at),
      ...deliveryOf(alert, t),
      read: alert.read,
      link: destination && reachable ? { href: withBusiness(destination.path, alert.profileId), label: t(`open.${destination.action}`) } : null,
    };
  });
}

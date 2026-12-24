import { useTranslations } from "next-intl";

import { AppIcon } from "@/ui/app/icons";
import { routeFor } from "@/ui/app/routes";

import { SCREEN_PATHS, type BugFrequency, type BugScreen } from "./bug-options";

export type TechnicalDetails = { version: string; browser: string | null; business: string | null };

const BLANK_LINES = ["96%", "88%", "54%"];

function ScreenIcon({ screen }: { screen: BugScreen | "" }) {
  const name = screen && screen !== "other" ? routeFor(SCREEN_PATHS[screen]).icon : "bug";
  return (
    <span className="bug-ticket-icon">
      <AppIcon name={name} size={18} />
    </span>
  );
}

export function BugTicket({
  what,
  screen,
  frequency,
  screenshotUrl,
  technical,
}: {
  what: string;
  screen: BugScreen | "";
  frequency: BugFrequency;
  screenshotUrl: string | null;
  technical: TechnicalDetails | null;
}) {
  const t = useTranslations("app.reportBug");
  const facts = technical ? (["business", "browser", "version"] as const).flatMap((id) => (technical[id] ? [{ id, value: technical[id] }] : [])) : [];

  return (
    <div className="bug-ticket">
      <div className="bug-ticket-head">
        <ScreenIcon screen={screen} />
        <span className="bug-ticket-screen">{screen ? t(`where.${screen}`) : t("whereEmpty")}</span>
        <span className="oml-chip">{t(`often.${frequency}`)}</span>
      </div>
      {what.trim() ? (
        <p className="bug-ticket-text">{what}</p>
      ) : (
        <span className="bug-ticket-blank" aria-hidden="true">
          {BLANK_LINES.map((width) => (
            <i key={width} style={{ width }} />
          ))}
        </span>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {screenshotUrl ? <img className="bug-ticket-shot" src={screenshotUrl} alt={t("screenshotAlt")} /> : null}
      {facts.length > 0 ? (
        <dl className="bug-ticket-facts">
          {facts.map(({ id, value }) => (
            <div key={id}>
              <dt>{t(`facts.${id}`)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

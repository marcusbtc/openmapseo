"use client";

import { ArrowDown, ArrowUp, Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { buildNow } from "../actions";
import { ReportCallback } from "../report-callback";
import type { ReportRow, ReportState, RowNumber } from "./report-list-model";
import { ReportOptions } from "./report-options";
import { useAnswer } from "@/ui/state/use-work";
import { useCanWrite } from "@/ui/app/writer";

const TONE: Record<ReportState, "ok" | "warn" | "bad" | undefined> = { opened: "ok", sent: undefined, ready: "warn", empty: "warn", missing: undefined, failed: "bad" };
const ARROWS = { up: ArrowUp, down: ArrowDown, same: null } as const;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase())
    .join("");

function NumberCell({ label, number }: { label: string; number: RowNumber | null }) {
  const t = useTranslations("app.clientReports");
  const Arrow = number?.change ? ARROWS[number.change.direction] : null;
  return (
    <div className="rl-cell">
      <span className="rl-cell-label">{label}</span>
      {number ? (
        <>
          <strong>{number.value}</strong>
          {number.change ? (
            <span className="rl-cell-change" data-direction={number.change.direction}>
              {Arrow ? <Arrow size={16} aria-hidden="true" /> : null}
              {number.change.text}
            </span>
          ) : null}
        </>
      ) : (
        <span className="rl-cell-none">{t("noNumber")}</span>
      )}
    </div>
  );
}

function CopyLink({ url, client }: { url: string; client: string }) {
  const t = useTranslations("app.clientReports");
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <>
      <button type="button" className="oml-btn2 oml-sm" onClick={copy} aria-label={`${t("copyLink")}: ${client}`}>
        <Link2 size={16} aria-hidden="true" />
        <span role="status">{state === "copied" ? t("copied") : t("copyLink")}</span>
      </button>
      {state === "failed" ? (
        <p className="oml-s oml-bad rl-problem" role="alert">
          {t("copyFailed")}
        </p>
      ) : null}
    </>
  );
}

function BuildButton({ row }: { row: ReportRow }) {
  const canWrite = useCanWrite();
  const t = useTranslations("app.clientReports");
  const [result, build, building] = useAnswer(buildNow, null);
  if (!canWrite) return null;
  return (
    <form action={build}>
      <input type="hidden" name="perfilId" value={row.id} />
      <input type="hidden" name="idioma" value={row.language} />
      <button type="submit" name="quando" value="anterior" className="oml-btn2 oml-sm" disabled={building} aria-busy={building}>
        {t("build")}
      </button>
      {result && !result.ok ? <ReportCallback result={result} /> : null}
    </form>
  );
}

function ReportRowItem({ row, month, emailOn }: { row: ReportRow; month: string; emailOn: boolean }) {
  const t = useTranslations("app.clientReports");
  return (
    <li className="rl-row">
      <div className="rl-client">
        <span className="oml-av" aria-hidden="true">
          {initials(row.name)}
        </span>
        <div>
          <h3 className="oml-h3">{row.name}</h3>
          {row.city ? <p className="oml-s">{row.city}</p> : null}
        </div>
      </div>
      <NumberCell label={t("column.contacts")} number={row.contacts} />
      <NumberCell label={t("column.place")} number={row.place} />
      <div className="rl-state">
        <span className="oml-chip" data-tone={TONE[row.state]}>
          {row.stateNote}
        </span>
        <span className="oml-s">{row.schedule?.next ? t("nextOn", { date: row.schedule.next }) : t("notScheduled")}</span>
      </div>
      <div className="rl-actions">
        {row.report ? (
          <>
            <a className="oml-btn2 oml-sm" href={row.report.page} target="_blank" rel="noopener">
              {t("open")}
            </a>
            <CopyLink url={row.report.share} client={row.name} />
          </>
        ) : (
          <BuildButton row={row} />
        )}
        <ReportOptions row={row} month={month} emailOn={emailOn} />
      </div>
    </li>
  );
}

export function ReportRows({ rows, month, emailOn }: { rows: ReportRow[]; month: string; emailOn: boolean }) {
  const t = useTranslations("app.clientReports");
  return (
    <section className="oml-card oml-flush rl-list" aria-label={t("listTitle")}>
      <div className="rl-head" aria-hidden="true">
        <span>{t("column.client")}</span>
        <span>{t("column.contacts")}</span>
        <span>{t("column.place")}</span>
        <span>{t("column.report", { month })}</span>
      </div>
      <ul>
        {rows.map((row) => (
          <ReportRowItem key={row.id} row={row} month={month} emailOn={emailOn} />
        ))}
      </ul>
    </section>
  );
}

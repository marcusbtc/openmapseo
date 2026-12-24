import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

import { shortDate, shortDay } from "@/features/reports/monthly/report-period";

import { APP_TIME_ZONE, capitalizeFirst, dateFormatter, formatDate, isoInZone } from "./dates";

const LATE_EVENING_IN_BRAZIL = "2026-12-17T02:43:00Z";
const SOURCE = new URL("../../", import.meta.url).pathname;
const HELPER = "platform/i18n/dates.ts";
const DATE_CALL = /new Intl\.DateTimeFormat\(|\.toLocaleDateString\(|\.toLocaleTimeString\(|\.toLocaleString\(/g;
const DATE_OPTION = /\b(dateStyle|timeStyle|weekday|month|hour)\b/;

function sourceFiles(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return name === "generated" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

function callArguments(source: string, open: number): string {
  let depth = 1;
  for (let at = open; at < source.length; at += 1) {
    if (source[at] === "(") depth += 1;
    if (source[at] === ")") depth -= 1;
    if (depth === 0) return source.slice(open, at);
  }
  return source.slice(open);
}

describe("dates in the app time zone", () => {
  it("formats a 02:43 UTC instant as the previous evening in America/Sao_Paulo", () => {
    assert.equal(APP_TIME_ZONE, "America/Sao_Paulo");
    assert.equal(formatDate(LATE_EVENING_IN_BRAZIL, "en", { year: "numeric", month: "short", day: "numeric" }), "Dec 16, 2026");
    assert.equal(formatDate(LATE_EVENING_IN_BRAZIL, "en", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }), "23:43");
    assert.equal(dateFormatter("en", { weekday: "long", day: "numeric", month: "long" }).format(new Date(LATE_EVENING_IN_BRAZIL)), "Wednesday, December 16");
    assert.equal(formatDate(LATE_EVENING_IN_BRAZIL, "pt-BR", { day: "numeric", month: "long" }), "16 de dezembro");
  });

  it("writes an ISO date-time with the offset of the app time zone", () => {
    assert.equal(isoInZone(new Date(LATE_EVENING_IN_BRAZIL)), "2026-12-16T23:43:00-03:00");
    assert.equal(isoInZone(new Date("2026-12-17T09:19:28.573Z")), "2026-12-17T06:19:28-03:00");
    assert.equal(isoInZone(new Date("2026-07-01T12:00:00Z"), "UTC"), "2026-07-01T12:00:00+00:00");
  });

  it("capitalizes the first letter the same way at every width", () => {
    assert.equal(capitalizeFirst("quinta-feira, 17 de dezembro", "pt-BR"), "Quinta-feira, 17 de dezembro");
    assert.equal(capitalizeFirst("jueves, 17 de diciembre", "es"), "Jueves, 17 de diciembre");
    assert.equal(capitalizeFirst("Thursday, December 17", "en"), "Thursday, December 17");
    assert.equal(capitalizeFirst("", "en"), "");
  });

  it("formats app dates with the medium date style used across the app, never the short numeric one", () => {
    const short: string[] = [];
    for (const file of sourceFiles(SOURCE)) {
      if (/dateStyle:\s*"short"/.test(readFileSync(file, "utf8"))) short.push(relative(SOURCE, file));
    }
    assert.deepEqual(short, []);
  });

  it("lets a caller keep UTC for calendar days that carry no time", () => {
    assert.equal(formatDate("2026-12-17T00:00:00Z", "en", { dateStyle: "medium", timeZone: "UTC" }), "Dec 17, 2026");
  });

  it("dates client reports by the reading time in the app time zone and by the calendar day for day values", () => {
    assert.equal(shortDate(LATE_EVENING_IN_BRAZIL, "en"), "Dec 16, 2026");
    assert.equal(shortDay("2026-12-17", "en"), "Dec 17, 2026");
  });

  it("every date or time formatted in src names a time zone or goes through dateFormatter", () => {
    const loose: string[] = [];
    for (const file of sourceFiles(SOURCE)) {
      const name = relative(SOURCE, file);
      if (name === HELPER) continue;
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(DATE_CALL)) {
        const args = callArguments(source, (match.index ?? 0) + match[0].length);
        if (!args.trim()) continue;
        if (match[0] === ".toLocaleString(" && !DATE_OPTION.test(args)) continue;
        if (!/\btimeZone\b/.test(args)) loose.push(`${name}: ${match[0]}${args.slice(0, 60)}`);
      }
    }
    assert.deepEqual(loose, [], `format dates with dateFormatter or formatDate from @/${HELPER.replace(/\.ts$/, "")} so they show in ${APP_TIME_ZONE}, not in the server's time zone`);
  });
});

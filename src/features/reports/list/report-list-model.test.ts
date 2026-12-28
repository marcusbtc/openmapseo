import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { byAttention, countStates, nextAction, reportState, type ReportRow, type ReportState } from "./report-list-model";

function row(name: string, state: ReportState): ReportRow {
  const report = state === "missing" ? null : { id: name, page: `/report/${name}`, share: `https://app.example/report/${name}`, pdf: `/report/${name}/pdf`, locked: false, error: null };
  return { id: name, name, city: null, language: "en", state, stateNote: state, report, schedule: null, hideNext: false, contacts: null, place: null, missing: [], months: [] };
}

describe("client reports list", () => {
  it("reads the state of a report from its delivery", () => {
    const sentAt = new Date("2026-12-03T12:00:00Z");
    assert.equal(reportState(null), "missing");
    assert.equal(reportState({ sentAt: null, opens: 0, sendError: null }), "ready");
    assert.equal(reportState({ sentAt: null, opens: 0, sendError: null }, false), "empty");
    assert.equal(reportState({ sentAt, opens: 0, sendError: null }), "sent");
    assert.equal(reportState({ sentAt, opens: 2, sendError: null }), "opened");
    assert.equal(reportState({ sentAt: null, opens: 0, sendError: "falhou" }), "failed");
  });

  it("puts what needs the agency first and keeps the order of equals", () => {
    const rows = [row("a", "opened"), row("b", "missing"), row("c", "sent"), row("d", "failed"), row("e", "missing"), row("f", "ready")];
    assert.deepEqual(byAttention(rows).map((entry) => entry.id), ["d", "b", "e", "f", "c", "a"]);
  });

  it("counts a failed sending as a report that is ready", () => {
    assert.deepEqual(countStates([row("a", "opened"), row("b", "failed"), row("c", "ready"), row("d", "missing")]), { opened: 1, sent: 0, ready: 2, empty: 0, missing: 1 });
  });

  it("offers one next step: build, then check, then wait, then done", () => {
    assert.equal(nextAction([]), null);
    assert.deepEqual(nextAction([row("a", "ready"), row("b", "missing"), row("c", "missing")]), { kind: "build", count: 2 });
    assert.deepEqual(nextAction([row("a", "opened"), row("b", "ready")]), { kind: "check", client: "b", page: "/report/b" });
    assert.deepEqual(nextAction([row("a", "opened"), row("b", "sent")]), { kind: "wait", count: 1, page: "/report/b" });
    assert.deepEqual(nextAction([row("a", "opened")]), { kind: "done", page: "/report/a" });
  });

  it("never offers an empty report as ready to share", () => {
    assert.deepEqual(nextAction([row("a b", "empty")]), { kind: "empty", client: "a b", page: "/app/grid?business=a%20b" });
  });
});

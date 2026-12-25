import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { RunState, UnreadPages } from "./actions";
import { runStatus } from "./run-status";

type Failure = Exclude<NonNullable<RunState["error"]>, "site_bloqueado">;

const FAILURES: Record<Failure, true> = { sem_perfil: true, sem_site: true, endereco: true, fora_do_ar: true, sem_leitura: true, plano: true, espera: true, falhou: true };
const UNREAD: Record<UnreadPages, true> = { no_profile: true, no_site: true, site_address: true, running: true, daily_limit: true, wait: true, failed: true };

const failedWith = (error: RunState["error"]): RunState => ({ ok: false, error, at: 0 });
const readWith = (unreadPages?: UnreadPages): RunState => ({ ok: true, error: null, at: 0, unreadPages });

describe("what the button of the site audit says about its check", () => {
  it("is ready before the first check and after one that read everything", () => {
    for (const state of [null, readWith()]) assert.deepEqual(runStatus(state, false), { kind: "ready", line: "siteAudit.runFree" });
  });

  it("is running while the check goes on, whatever the check before it said", () => {
    for (const state of [null, readWith("wait"), failedWith("falhou"), failedWith("site_bloqueado")]) assert.deepEqual(runStatus(state, true), { kind: "running", line: "siteAudit.runWait" });
  });

  it("keeps a site that refuses automated visits apart, because its notice says what to do", () => {
    assert.deepEqual(runStatus(failedWith("site_bloqueado"), false), { kind: "blocked", line: null });
  });

  it("says why nothing was checked, or why the pages were not read", () => {
    assert.deepEqual(runStatus(failedWith("espera"), false), { kind: "failed", line: "siteAudit.errors.espera" });
    assert.deepEqual(runStatus(readWith("daily_limit"), false), { kind: "failed", line: "siteCrawl.errors.daily_limit" });
  });

  it("has every line in every language", async () => {
    const failures = [...Object.keys(FAILURES).map((error) => failedWith(error as Failure)), ...Object.keys(UNREAD).map((code) => readWith(code as UnreadPages))];
    const lines = [runStatus(null, false), runStatus(null, true), ...failures.map((state) => runStatus(state, false))].map((status) => status.line);
    for (const locale of ["en", "pt-BR", "es"]) {
      const { default: messages } = await import(`../../../messages/${locale}.json`, { with: { type: "json" } });
      for (const line of lines) assert.equal(typeof line!.split(".").reduce((tree, key) => tree?.[key], messages.app), "string", `${locale} ${line}`);
    }
  });
});

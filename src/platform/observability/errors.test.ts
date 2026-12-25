import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { envelopeSentry, readDsn, logLine, logError } from "./errors";

const ctx = { metodo: "GET", rota: "/report/[token]", tipo: "render" };

describe("error logging", () => {
  it("reads the Sentry DSN", () => {
    assert.deepEqual(readDsn("https://abc123@o1.ingest.sentry.io/42"), {
      url: "https://o1.ingest.sentry.io/api/42/envelope/",
      chave: "abc123",
    });
    assert.equal(readDsn(""), null);
    assert.equal(readDsn("nada"), null);
    assert.equal(readDsn("https://o1.ingest.sentry.io/42"), null);
  });

  it("the log line carries the file route, not the URL", () => {
    const l = JSON.parse(logLine(new Error("caiu"), ctx, new Date("2026-12-13T00:00:00Z")));
    assert.equal(l.rota, "/report/[token]");
    assert.equal(l.mensagem, "caiu");
    assert.equal(l.em, "2026-12-13T00:00:00.000Z");
  });

  it("leaves the keys and tokens of openmapseo.com out of the message and the stack", () => {
    const line = logLine(new Error("refused omsat_abc-123 and omsrt_def_456, key oms_ghi789"), ctx);
    assert.equal(JSON.parse(line).mensagem, "refused [openmapseo-token] and [openmapseo-token], key [openmapseo-token]");
    assert.equal(/omsat_|omsrt_|oms_/.test(line), false);
  });

  it("builds the envelope in three lines", () => {
    const e = envelopeSentry(new TypeError("x"), ctx, "https://k@h/1", new Date(0), "id1").split("\n");
    assert.equal(e.length, 3);
    assert.equal(JSON.parse(e[1]).type, "event");
    const ev = JSON.parse(e[2]);
    assert.equal(ev.exception.values[0].type, "TypeError");
    assert.equal(ev.transaction, "GET /report/[token]");
  });

  it("without a DSN does not call the network; with a DSN calls and swallows failures", async () => {
    const before = process.env.SENTRY_DSN;
    const originalError = console.error;
    console.error = () => {};
    try {
      let calls = 0;
      const fake = (async () => {
        calls++;
        throw new Error("offline");
      }) as unknown as typeof fetch;
      delete process.env.SENTRY_DSN;
      await logError(new Error("a"), ctx, fake);
      assert.equal(calls, 0);
      process.env.SENTRY_DSN = "https://k@h.example/7";
      await logError(new Error("a"), ctx, fake);
      assert.equal(calls, 1);
    } finally {
      console.error = originalError;
      if (before === undefined) delete process.env.SENTRY_DSN;
      else process.env.SENTRY_DSN = before;
    }
  });
});

import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import sharp from "sharp";

import { MAX_SCREENSHOT_BYTES } from "./bug-options";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

process.env.DATABASE_URL = `file:${path.join(tmpdir(), "bug-send-unused.db")}`;

const { sendBugReportToTelegram } = await import("./bug-send");
const { readScreenshot } = await import("./bug-screenshot");
const { bugDelivery } = await import("../monthly/delivery");

const NAMES = ["OPENMAPSEO_ADMINS", "BUG_REPORTS_EMAIL", "TELEGRAM_BOT_TOKEN", "BUG_REPORTS_TELEGRAM_CHAT_ID", "TELEGRAM_SALES_CHAT_ID"] as const;
const saved = Object.fromEntries(NAMES.map((name) => [name, process.env[name]]));
const chat = { token: "123:abc", chatId: "-100200" };

beforeEach(() => {
  for (const name of NAMES) delete process.env[name];
});
afterEach(() => {
  for (const name of NAMES) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
});

function telegram(failOn?: string) {
  const calls: Array<{ method: string; body: unknown }> = [];
  const delivery = (async (url: string, init: RequestInit) => {
    const method = url.split("/").at(-1)!;
    calls.push({ method, body: init.body });
    return new Response("{}", { status: method === failOn ? 400 : 200 });
  }) as typeof fetch;
  return { calls, delivery };
}

describe("bug report: where it goes", () => {
  it("goes to the report group, or to the chat of the other alerts when no group is set", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "123:abc";
    process.env.TELEGRAM_SALES_CHAT_ID = "-1";
    assert.deepEqual(await bugDelivery(), { estado: "pronta", para: [], chat: { token: "123:abc", chatId: "-1" } });
    process.env.BUG_REPORTS_TELEGRAM_CHAT_ID = "-2";
    assert.deepEqual(await bugDelivery(), { estado: "pronta", para: [], chat: { token: "123:abc", chatId: "-2" } });
  });

  it("is closed without an address and without a chat", async () => {
    assert.deepEqual(await bugDelivery(), { estado: "semDestino" });
    process.env.BUG_REPORTS_TELEGRAM_CHAT_ID = "-2";
    assert.deepEqual(await bugDelivery(), { estado: "semDestino" });
  });
});

describe("bug report: Telegram delivery", () => {
  it("sends every text in order and then the screenshot", async () => {
    const { calls, delivery } = telegram();
    await sendBugReportToTelegram(chat, ["one", "two"], Buffer.from("jpg"), delivery);
    assert.deepEqual(calls.map((call) => call.method), ["sendMessage", "sendMessage", "sendPhoto"]);
    const photo = calls[2].body as FormData;
    assert.equal(photo.get("chat_id"), "-100200");
    assert.equal((photo.get("photo") as File).size, 3);
  });

  it("counts as delivered when only the screenshot is refused, and fails when the text is", async (t) => {
    const log = t.mock.method(console, "error", () => {});
    await sendBugReportToTelegram(chat, ["one"], Buffer.from("jpg"), telegram("sendPhoto").delivery);
    assert.equal(log.mock.callCount(), 1);
    await assert.rejects(sendBugReportToTelegram(chat, ["one"], null, telegram("sendMessage").delivery), /status 400/);
  });
});

describe("bug report: screenshot", () => {
  it("shrinks an image to a JPEG and drops its metadata", async () => {
    const png = await sharp({ create: { width: 3000, height: 1500, channels: 4, background: "#09274280" } }).withMetadata({ exif: { IFD0: { Copyright: "secret" } } }).png().toBuffer();
    const read = await readScreenshot(new File([new Uint8Array(png)], "shot.png", { type: "image/png" }));
    assert.ok(read.ok && read.image);
    const meta = await sharp(read.image).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height, meta.exif], ["jpeg", 2000, 1000, undefined]);
  });

  it("accepts a report without one, and refuses a big file or a file that is not an image", async () => {
    assert.deepEqual(await readScreenshot(null), { ok: true, image: null });
    assert.deepEqual(await readScreenshot(new File([], "")), { ok: true, image: null });
    assert.deepEqual(await readScreenshot(new File(["hello"], "shot.png", { type: "image/png" })), { ok: false, codigo: "screenshotFormat" });
    assert.deepEqual(await readScreenshot(new File([new Uint8Array(MAX_SCREENSHOT_BYTES + 1)], "shot.png")), { ok: false, codigo: "screenshotSize" });
  });
});

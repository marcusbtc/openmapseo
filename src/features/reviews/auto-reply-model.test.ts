import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { autoProgress, autoReplyStatus, replyWithinHours, retryDelayMs, sameReply } from "./auto-reply-model";

const since = new Date("2027-01-10T12:00:00Z");
const on = { status: "on", enabledAt: since, credits: 1, problem: null };
const fine = { price: 1, canPay: true, googleReady: true, aiReady: true };

describe("automatic reply setting", () => {
  it("is off without a row or with an unknown status", () => {
    assert.deepEqual(autoReplyStatus(null, fine), { status: "off" });
    assert.deepEqual(autoReplyStatus({ ...on, status: "off" }, fine), { status: "off" });
    assert.deepEqual(autoReplyStatus({ ...on, status: "yes" }, fine), { status: "off" });
  });

  it("says why it is blocked", () => {
    const reason = (setting: Partial<typeof on> | { problem: string }, conditions: Partial<typeof fine>) => {
      const status = autoReplyStatus({ ...on, ...setting }, { ...fine, ...conditions });
      return status.status === "blocked" ? status.reason : status.status;
    };
    assert.equal(reason({}, {}), "on");
    assert.equal(reason({}, { price: 0 }), "on");
    assert.equal(reason({}, { price: 2 }), "price_changed");
    assert.equal(reason({}, { googleReady: false }), "google_access");
    assert.equal(reason({ problem: "google_access" }, {}), "google_access");
    assert.equal(reason({}, { aiReady: false }), "ai_unavailable");
    assert.equal(reason({ problem: "ai_unavailable" }, {}), "ai_unavailable");
    assert.equal(reason({}, { canPay: false }), "no_credits");
  });
});

describe("automatic reply progress", () => {
  const empty = { autoState: null, autoReason: null, autoText: null, autoAt: null };

  it("reads only complete records", () => {
    assert.deepEqual(autoProgress(empty), { step: "none" });
    assert.deepEqual(autoProgress({ ...empty, autoState: "working" }), { step: "working" });
    assert.deepEqual(autoProgress({ ...empty, autoState: "published", autoText: "Thanks", autoAt: since }), { step: "published", text: "Thanks", at: since });
    assert.deepEqual(autoProgress({ ...empty, autoState: "held", autoReason: "turned_off", autoAt: since }), { step: "held", reason: "turned_off", at: since });
    assert.deepEqual(autoProgress({ ...empty, autoState: "held", autoReason: "other", autoAt: since }), { step: "none" });
    assert.deepEqual(autoProgress({ ...empty, autoState: "published" }), { step: "none" });
  });

  it("waits longer after each failure and stays inside the hourly run", () => {
    assert.deepEqual([1, 2, 3, 4, 5].map((failures) => Math.round(retryDelayMs(failures) / 3_600_000)), [1, 2, 4, 8, 16]);
    assert.ok(retryDelayMs(1) < 3_600_000);
  });

  it("compares replies without caring about spacing", () => {
    assert.ok(sameReply("Thank you,\n Ana! ", "Thank you, Ana!"));
    assert.ok(!sameReply("Thank you, Ana!", "Thank you, Bia!"));
  });

  it("tells how long a reply can take", () => {
    assert.equal(replyWithinHours("every_6_hours"), 7);
    assert.equal(replyWithinHours("daily"), 25);
    assert.equal(replyWithinHours("off"), null);
  });
});

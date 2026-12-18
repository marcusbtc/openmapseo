import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";

import { checkAddress, checkUrl, isBlockedIp } from "./address";
import { chatBody } from "./chat";
import { eventOfAlert, readEvents, WEBHOOK_EVENTS } from "./events";
import { nextAttempt, MAX_ATTEMPTS } from "./retry";
import { signatureHeader, signPayload, verifySignature } from "./signature";

describe("webhook events", () => {
  it("maps every alert kind to one outgoing event", () => {
    assert.equal(eventOfAlert("avaliacao_nova"), "review.new");
    assert.equal(eventOfAlert("avaliacao_negativa"), "review.new");
    assert.equal(eventOfAlert("posicao"), "rank.changed");
    assert.equal(eventOfAlert("ficha"), "profile.changed");
    assert.equal(eventOfAlert("protection"), "profile.changed");
    assert.equal(eventOfAlert("suspensao"), "profile.changed");
    assert.equal(eventOfAlert("campaign_balance"), "balance.low");
    assert.equal(eventOfAlert("post_failed"), "post.failed");
    assert.deepEqual([...WEBHOOK_EVENTS], ["review.new", "rank.changed", "profile.changed", "run.finished", "balance.low", "post.failed"]);
  });

  it("keeps only known events, without repeats, and falls back to every event", () => {
    assert.deepEqual(readEvents(["rank.changed", "nope", "rank.changed", "review.new"]), ["review.new", "rank.changed"]);
    assert.deepEqual(readEvents("[\"balance.low\"]"), ["balance.low"]);
    assert.deepEqual(readEvents([]), [...WEBHOOK_EVENTS]);
    assert.deepEqual(readEvents("garbage"), [...WEBHOOK_EVENTS]);
  });
});

describe("webhook signature", () => {
  it("signs the timestamp and the exact body with HMAC-SHA256", () => {
    const body = JSON.stringify({ event: "review.new" });
    const expected = createHmac("sha256", "whsec_test").update(`1700000000.${body}`).digest("hex");
    assert.equal(signPayload("whsec_test", 1700000000, body), expected);
    assert.equal(signatureHeader("whsec_test", 1700000000, body), `t=1700000000,v1=${expected}`);
  });

  it("verifies a fresh signature and refuses a changed body, a wrong secret or an old timestamp", () => {
    const body = "{\"a\":1}";
    const header = signatureHeader("whsec_test", 1700000000, body);
    assert.equal(verifySignature("whsec_test", header, body, 1700000100), true);
    assert.equal(verifySignature("whsec_test", header, "{\"a\":2}", 1700000100), false);
    assert.equal(verifySignature("other", header, body, 1700000100), false);
    assert.equal(verifySignature("whsec_test", header, body, 1700000000 + 3600), false);
    assert.equal(verifySignature("whsec_test", "garbage", body, 1700000100), false);
  });
});

describe("webhook addresses", () => {
  it("blocks private, loopback, link-local, carrier-grade, multicast and unspecified addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "198.18.0.1"]) {
      assert.equal(isBlockedIp(ip), true, ip);
    }
    for (const ip of ["8.8.8.8", "172.32.0.1", "1.1.1.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) {
      assert.equal(isBlockedIp(ip), false, ip);
    }
  });

  it("needs https in production, refuses credentials, odd ports and raw private hosts", () => {
    assert.deepEqual(checkUrl("https://hooks.example.com/in", { production: true }), { ok: true, url: new URL("https://hooks.example.com/in") });
    assert.deepEqual(checkUrl("http://hooks.example.com/in", { production: true }), { ok: false, code: "https" });
    assert.equal(checkUrl("http://hooks.example.com/in", { production: false }).ok, true);
    assert.deepEqual(checkUrl("ftp://hooks.example.com", { production: false }), { ok: false, code: "url" });
    assert.deepEqual(checkUrl("https://user:pass@hooks.example.com", { production: true }), { ok: false, code: "url" });
    assert.deepEqual(checkUrl("https://127.0.0.1/hook", { production: true }), { ok: false, code: "private" });
    assert.deepEqual(checkUrl("https://[::1]/hook", { production: true }), { ok: false, code: "private" });
    assert.deepEqual(checkUrl("https://localhost/hook", { production: true }), { ok: false, code: "private" });
    assert.deepEqual(checkUrl("not a url", { production: true }), { ok: false, code: "url" });
  });

  it("only accepts Slack and Discord incoming-webhook addresses for those channels", () => {
    assert.equal(checkUrl("https://hooks.slack.com/services/T0/B0/xyz", { production: true, kind: "slack" }).ok, true);
    assert.deepEqual(checkUrl("https://example.com/services/T0", { production: true, kind: "slack" }), { ok: false, code: "slack" });
    assert.equal(checkUrl("https://discord.com/api/webhooks/1/abc", { production: true, kind: "discord" }).ok, true);
    assert.deepEqual(checkUrl("https://discord.com/channels/1", { production: true, kind: "discord" }), { ok: false, code: "discord" });
  });

  it("refuses a host when any address it resolves to is private, after the DNS lookup", async () => {
    const lookup = (answers: string[]) => async () => answers.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));
    assert.deepEqual(await checkAddress("hooks.example.com", lookup(["93.184.216.34"])), { ok: true, address: "93.184.216.34", family: 4 });
    assert.deepEqual(await checkAddress("rebind.example.com", lookup(["93.184.216.34", "10.0.0.5"])), { ok: false, code: "private" });
    assert.deepEqual(await checkAddress("nowhere.example.com", async () => []), { ok: false, code: "dns" });
    assert.deepEqual(
      await checkAddress("fail.example.com", async () => {
        throw new Error("ENOTFOUND");
      }),
      { ok: false, code: "dns" },
    );
  });
});

describe("webhook retries", () => {
  it("backs off 1, 5, 30 minutes, 2 and 12 hours, then stops", () => {
    const now = new Date("2027-01-01T00:00:00Z");
    const minutes = [1, 2, 3, 4, 5].map((attempt) => ((nextAttempt(attempt, now)?.getTime() ?? 0) - now.getTime()) / 60_000);
    assert.deepEqual(minutes, [1, 5, 30, 120, 720]);
    assert.equal(nextAttempt(MAX_ATTEMPTS, now), null);
    assert.equal(MAX_ATTEMPTS, 6);
  });
});

describe("chat messages", () => {
  const message = { event: "review.new" as const, title: "New 2-star review on Bakery", lines: ["Ana: cold bread"], link: "https://app.example.com/app/alerts" };

  it("formats Slack with a text fallback and a section block", () => {
    const body = chatBody("slack", message) as { text: string; blocks: Array<{ type: string; text?: { type: string; text: string } }> };
    assert.equal(body.text, "New 2-star review on Bakery");
    assert.equal(body.blocks[0].type, "section");
    assert.match(body.blocks[0].text!.text, /\*New 2-star review on Bakery\*\nAna: cold bread\n<https:\/\/app\.example\.com\/app\/alerts\|/);
  });

  it("formats Discord as an embed and escapes mentions", () => {
    const body = chatBody("discord", { ...message, title: "@everyone look" }) as { content: string; allowed_mentions: { parse: string[] }; embeds: Array<{ title: string; description: string; url?: string; color: number }> };
    assert.deepEqual(body.allowed_mentions, { parse: [] });
    assert.equal(body.embeds[0].title, "@\u200beveryone look");
    assert.equal(body.embeds[0].url, "https://app.example.com/app/alerts");
    assert.equal(typeof body.embeds[0].color, "number");
  });
});

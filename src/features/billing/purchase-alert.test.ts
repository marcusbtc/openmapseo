import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { CreditedPurchase } from "@/features/billing/stripe/credit";

import { purchaseAlertText, sendPurchaseAlert } from "./purchase-alert";

const purchase: CreditedPurchase = {
  accountId: "acc_1",
  eventId: "evt_1",
  sessionId: "cs_1",
  packId: "starter_pack",
  credits: 1200,
  cents: 1990,
  balance: 1500,
  locale: "pt-BR",
  customerEmail: "buyer@example.com",
};

const chat = { token: "123:abc", chatId: "-100200" };

type Call = { url: string; body: Record<string, unknown> };

function recorder(status = 200) {
  const calls: Call[] = [];
  const delivery = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return new Response("{}", { status });
  }) as typeof fetch;
  return { calls, delivery };
}

describe("purchase alert", () => {
  it("shows the amount, credits and pack", () => {
    assert.equal(purchaseAlertText(purchase), "💰 New purchase: US$\u00a019.90\n1,200 credits · starter_pack");
  });

  it("drops the cents on a whole amount", () => {
    assert.match(purchaseAlertText({ ...purchase, cents: 4900 }), /US\$\u00a049\n/);
  });

  it("never carries the buyer's email or account", () => {
    const text = purchaseAlertText(purchase);
    assert.doesNotMatch(text, /buyer@example\.com|acc_1/);
  });

  it("posts the text to the sales chat", async () => {
    const { calls, delivery } = recorder();
    await sendPurchaseAlert(purchase, chat, delivery);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.telegram.org/bot123:abc/sendMessage");
    assert.equal(calls[0].body.chat_id, "-100200");
    assert.equal(calls[0].body.text, purchaseAlertText(purchase));
  });

  it("sends nothing without a configured chat", async () => {
    const { calls, delivery } = recorder();
    await sendPurchaseAlert(purchase, null, delivery);
    assert.equal(calls.length, 0);
  });

  it("does not throw when Telegram refuses", async () => {
    const { delivery } = recorder(500);
    await assert.doesNotReject(sendPurchaseAlert(purchase, chat, delivery));
  });

  it("does not throw when the network fails", async () => {
    const failing = (async () => {
      throw new Error("offline");
    }) as typeof fetch;
    await assert.doesNotReject(sendPurchaseAlert(purchase, chat, failing));
  });
});

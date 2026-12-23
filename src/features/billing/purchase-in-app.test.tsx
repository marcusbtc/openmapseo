import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { NextIntlClientProvider, createTranslator, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

registerHooks({
  load: (url, context, nextLoad) => (url.endsWith(".css") ? { format: "module", source: "", shortCircuit: true } : nextLoad(url, context)),
});

const { checkoutReturnUrls, purchaseBack } = await import("./purchase");
const { OffersScreen } = await import("./purchase-screen");

type Translate = (key: string, values?: Record<string, string | number>) => string;

const messages = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8")) as Messages;
const translate = (namespace: string) => createTranslator({ locale: "en", messages, namespace: namespace as never }) as unknown as Translate;
const page = readFileSync(new URL("../../app/app/purchase/page.tsx", import.meta.url), "utf8");
const pay = async () => undefined;

function render(canPay: boolean, notice: string | null = null, canBuy = true): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="America/Sao_Paulo">
      <OffersScreen t={translate("app.purchase")} offerT={translate("offer")} locale="en" balance={23} feePercent={4} canPay={canPay} canBuy={canBuy} notice={notice} plan={null} payAction={pay} />
    </NextIntlClientProvider>,
  );
}

describe("buying credits inside the app", () => {
  it("sends an in-app buyer back to the app on an error or a cancelled checkout", () => {
    assert.equal(purchaseBack({ locked: false, fromApp: true }), "/app/purchase");
    assert.equal(purchaseBack({ locked: false, fromApp: false }), "/app/purchase");
    assert.equal(purchaseBack({ locked: true, fromApp: true }), "/activate");
    assert.match(checkoutReturnUrls("https://x.test", { locked: false, fromApp: true }).cancelUrl, /^https:\/\/x\.test\/app\/purchase\?canceled=1$/);
    assert.match(checkoutReturnUrls("https://x.test", { locked: false, fromApp: false }).cancelUrl, /^https:\/\/x\.test\/app\/purchase\?canceled=1$/);
    assert.match(checkoutReturnUrls("https://x.test", { locked: false, fromApp: true }).successUrl, /^https:\/\/x\.test\/app\/purchase\?session=\{CHECKOUT_SESSION_ID\}&at=\d+$/);
  });

  it("shows the plans and the pay-as-you-go form in the app, with one h1, one primary button and the balance", () => {
    const html = render(true);
    assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1);
    assert.match(html, /data-offer-choice/);
    assert.equal((html.match(/name="from" value="app"/g) ?? []).length, 2);
    assert.equal((html.match(/class="oml-btn"/g) ?? []).length, 1);
    assert.match(html, /23 credits/);
  });

  it("says when checkout is not set up instead of showing forms", () => {
    const html = render(false, "Nothing was charged.");
    assert.doesNotMatch(html, /data-offer-choice/);
    assert.match(html, /Nothing was charged\./);
  });

  it("shows no purchase buttons to a team member who may not buy, and says who can", () => {
    const html = render(true, null, false);
    assert.doesNotMatch(html, /data-offer-choice/);
    assert.match(html, /Only the account owner or a manager can buy credits\./);
    assert.match(page, /canBuy=\{manages\}/);
  });

  it("app screens send a buyer to the in-app purchase page, not to the public pricing page", () => {
    assert.doesNotMatch(readFileSync(new URL("../../app/app/profile/page.tsx", import.meta.url), "utf8"), /href="\/pricing"/);
    const files = ["features/profile/credits-fold.tsx", "features/health/read-now.tsx", "features/citations/check-now.tsx", "features/organic-rank/track-button.tsx", "features/domain/analyze-form.tsx", "features/competitors/search.tsx", "features/competitors/gap-search.tsx", "features/ai-overview/check-button.tsx", "features/grid/run-grid.tsx"];
    for (const file of files) {
      const source = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
      assert.doesNotMatch(source, /href="\/pricing"/, file);
      assert.match(source, /href=\{PURCHASE_PATH\}/, file);
    }
  });

  it("no longer redirects /app/purchase to the public pricing page", () => {
    assert.doesNotMatch(page, /redirect\("\/pricing"\)/);
    assert.match(page, /<OffersScreen\s/);
  });
});

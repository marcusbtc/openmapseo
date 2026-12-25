import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { HostedService } from "@/platform/hosted/state";

import { BillingProvider, WhenBilling } from "./when-billing";

const page = (on: boolean, hosted: readonly HostedService[] = []) =>
  renderToStaticMarkup(
    <BillingProvider on={on} hosted={hosted}>
      <button>Run</button>
      <WhenBilling uses="data">
        <p>Balance: 0 credits</p>
      </WhenBilling>
      <WhenBilling uses={["data", "text"]}>
        <p>Themes: 6 credits</p>
      </WhenBilling>
      <WhenBilling>
        <p>Protection: 10 credits a month</p>
      </WhenBilling>
    </BillingProvider>,
  );

describe("prices and balances", () => {
  it("show while credits are charged", () => assert.match(page(true), /Balance: 0 credits.*Themes: 6 credits.*Protection: 10 credits/));
  it("disappear when billing is off", () => assert.equal(page(false), "<button>Run</button>"));
  it("show for what runs on openmapseo.com, and only for that", () => {
    assert.equal(page(false, ["data"]), "<button>Run</button><p>Balance: 0 credits</p><p>Themes: 6 credits</p>");
    assert.equal(page(false, ["text"]), "<button>Run</button><p>Themes: 6 credits</p>");
    assert.equal(page(false, ["image"]), "<button>Run</button>");
  });
});

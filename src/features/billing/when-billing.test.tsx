import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { BillingProvider, WhenBilling } from "./when-billing";

const page = (on: boolean) =>
  renderToStaticMarkup(
    <BillingProvider on={on}>
      <button>Run</button>
      <WhenBilling>
        <p>Balance: 0 credits</p>
      </WhenBilling>
    </BillingProvider>,
  );

describe("prices and balances", () => {
  it("show while credits are charged", () => assert.match(page(true), /Balance: 0 credits/));
  it("disappear when billing is off", () => assert.equal(page(false), "<button>Run</button>"));
});

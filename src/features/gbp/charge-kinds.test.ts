import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CHARGED_AS, kindOf, leavesOpenRun, RECOVERY, type ChargeKind, type ChargeReference, type DirectReference } from "./charge-kinds";
import { PRICE_ITEMS } from "./prices";

describe("the kinds of charge", () => {
  it("are read from the reference of a charge", () => {
    assert.equal(kindOf("grade:p1:key-00001"), "grade");
    assert.equal(kindOf("post-month-image:key-00001"), "post-month-image");
    assert.equal(kindOf("grades:p1:key-00001"), null);
    assert.equal(kindOf("toString:key-00001"), null);
  });

  it("are all paid by a price item, and every price item says how it is charged", () => {
    assert.deepEqual(Object.keys(CHARGED_AS).sort(), [...PRICE_ITEMS].sort());
    const charged = new Set<ChargeKind>(Object.values(CHARGED_AS).flat());
    assert.deepEqual([...charged].sort(), Object.keys(RECOVERY).sort());
  });

  it("leave an open run only when nothing else proves the delivery", () => {
    assert.equal(leavesOpenRun("post-image:key-00001"), true);
    assert.equal(leavesOpenRun("grade:p1:key-00001"), false);
    assert.equal(leavesOpenRun("unknown:key-00001"), false);
  });

  it("do not compile for a reference whose recovery nobody decided", () => {
    const booked: ChargeReference[] = ["grade:p1:key-00001", "post-image:key-00001"];
    // @ts-expect-error
    booked.push("new-feature:key-00001");
    // @ts-expect-error
    const paidByAnotherItem: ChargeReference<"saude"> = "grade:p1:key-00001";
    // @ts-expect-error
    const withoutItsOpenRun: DirectReference<"postImage"> = "post-image:key-00001";
    assert.deepEqual([...booked, paidByAnotherItem, withoutItsOpenRun].map(kindOf), ["grade", "post-image", null, "grade", "post-image"]);
  });
});

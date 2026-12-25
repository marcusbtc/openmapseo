import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { hubAccounts, hubState, MAX_ACCOUNTS, MAX_BUSINESSES } from "./hub";

const account = (id: string, error: { code: string; status: number } | null = null) => ({ id, name: `Account ${id}`, type: "LOCATION_GROUP", error });
const location = (googleAccount: string, title: string, selected = false) => ({ googleAccount, accountName: `Account ${googleAccount}`, accountType: "LOCATION_GROUP", title, selected });

describe("accounts drawn beside the Google connection", () => {
  it("puts the account with most businesses in use first and its businesses in use first", () => {
    const { shown } = hubAccounts([account("a"), account("b")], [location("a", "Ash"), location("b", "Birch"), location("b", "Cedar", true)]);
    assert.deepEqual(shown.map(({ id, inUse, listed }) => [id, inUse, listed]), [["b", 1, 2], ["a", 0, 1]]);
    assert.deepEqual(shown[0]?.businesses.map(({ title }) => title), ["Cedar", "Birch"]);
  });

  it("leaves out an account without businesses, but keeps one that Google refused", () => {
    const { shown } = hubAccounts([account("a"), account("b", { code: "forbidden", status: 403 })], []);
    assert.deepEqual(shown.map(({ id, failed }) => [id, failed]), [["b", true]]);
  });

  it("draws an account known only from its businesses", () => {
    assert.deepEqual(hubAccounts([], [location("a", "Ash", true)]).shown.map(({ name, inUse }) => [name, inUse]), [["Account a", 1]]);
  });

  it("counts what does not fit instead of drawing it", () => {
    const ids = Array.from({ length: MAX_ACCOUNTS + 2 }, (_, index) => `a${index}`);
    const many = Array.from({ length: MAX_BUSINESSES + 3 }, (_, index) => location("a0", `Shop ${index}`, true));
    const { shown, hidden } = hubAccounts(ids.map((id) => account(id)), [...many, ...ids.slice(1).map((id) => location(id, "Ash"))]);
    assert.equal(shown.length, MAX_ACCOUNTS);
    assert.equal(hidden, 2);
    assert.equal(shown[0]?.businesses.length, MAX_BUSINESSES);
    assert.equal(shown[0]?.hidden, 3);
    assert.equal(shown[0]?.inUse, MAX_BUSINESSES + 3);
  });
});

describe("state of the Google connection", () => {
  it("tells apart no connection, expired access, no businesses and ready", () => {
    assert.equal(hubState(null, 0), "off");
    assert.equal(hubState({ broken: true }, 9), "expired");
    assert.equal(hubState({ broken: false }, 0), "empty");
    assert.equal(hubState({ broken: false }, 9), "ready");
  });
});

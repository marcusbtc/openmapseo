import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { queryProfile, listingOf, readProfileBody, buildCall, type ProfileRequest } from "./profile";

const REQUEST: ProfileRequest = {
  cid: "99887766",
  placeId: "ChIJpetshopdolago",
  latitude: -25.5163,
  longitude: -54.5854,
  search: null,
  invite: true,
  kgId: null,
};

const BODY = {
  tasks: [{ result: [{ items: [{ title: "Pet Shop do Lago", category: "Pet shop", place_id: "ChIJpetshopdolago", cid: "99887766", is_claimed: true }] }] }],
};

describe("extension profile", () => {
  it("rejects HTML and calls DataForSEO, not Google", async () => {
    assert.equal(readProfileBody({ html: "<div>secret</div>", placeId: "ChIJpetshopdolago" }).ok, false);
    const read = readProfileBody(REQUEST);
    assert.equal(read.ok, true);
    if (!read.ok) return;
    const call = buildCall(read.request);
    assert.equal(call?.endpoint, "business_data/google/my_business_info/live");
    assert.equal(JSON.stringify(call).includes("<"), false);
    let url = "";
    const listing = await queryProfile(read.request, {
      access: { via: "dataforseo", login: "login", password: "password" },
      fetch: async (input) => {
        url = String(input);
        return new Response(JSON.stringify(BODY), { status: 200 });
      },
    });
    assert.match(url, /^https:\/\/api\.dataforseo\.com\//);
    assert.doesNotMatch(url, /googleapis|google\.com/);
    assert.equal(listing.name, "Pet Shop do Lago");
    assert.equal(listing.claimed, true);
    assert.equal(listing.invite, true);
    assert.equal(listing.source, "dataforseo");
  });

  it("without the provider key returns only what the page identified", async () => {
    const listing = await queryProfile(REQUEST, { access: null, fetch });
    assert.equal(listing.name, null);
    assert.equal(listing.claimed, null);
    assert.equal(listing.cid, "99887766");
    assert.equal(listing.placeId, "ChIJpetshopdolago");
    assert.equal(listing.latitude, -25.5163);
    assert.equal(listing.source, "page");
    assert.equal(listingOf(REQUEST, null).category, null);
  });
});

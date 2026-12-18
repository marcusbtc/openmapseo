import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { followMapsLink, isCid, readPlaceInput, resolvePlaceInput } from "./target";

const FULL = "https://www.google.com/maps/place/Padaria+Bella/@-23.55,-46.66,17z/data=!3m1!4b1!4m6!3m5!1s0x94ce59c8da0aa315:0xd59f9431f2c9776a!8m2!3d-23.55!4d-46.66";

describe("pre-analysis input", () => {
  it("takes a Place ID or a CID as typed", () => {
    assert.deepEqual(readPlaceInput(" ChIJN1t_tDeuEmsRUsoyG83frY4 "), { kind: "id", id: "ChIJN1t_tDeuEmsRUsoyG83frY4" });
    assert.deepEqual(readPlaceInput("15393184993623242602"), { kind: "id", id: "15393184993623242602" });
    assert.deepEqual(readPlaceInput("cid:15393184993623242602"), { kind: "id", id: "15393184993623242602" });
    assert.equal(isCid("15393184993623242602"), true);
    assert.equal(isCid("ChIJN1t_tDeuEmsRUsoyG83frY4"), false);
  });

  it("reads the id from a full Maps link and asks to follow a short one", () => {
    assert.deepEqual(readPlaceInput(FULL), { kind: "id", id: "15393184993623242602" });
    assert.deepEqual(readPlaceInput("https://www.google.com/maps/search/?api=1&query=Bella&query_place_id=ChIJN1t_tDeuEmsRUsoyG83frY4"), { kind: "id", id: "ChIJN1t_tDeuEmsRUsoyG83frY4" });
    assert.deepEqual(readPlaceInput("https://maps.app.goo.gl/AbCdEf123"), { kind: "short", url: "https://maps.app.goo.gl/AbCdEf123" });
    assert.deepEqual(readPlaceInput("https://www.google.com/maps/place/Padaria+Bella/@-23.55,-46.66,17z"), { kind: "no_id" });
    assert.deepEqual(readPlaceInput("https://example.com/maps/place/x"), { kind: "invalid" });
    assert.deepEqual(readPlaceInput("ab"), { kind: "invalid" });
  });

  it("follows a short link on the server to the full one", async () => {
    const seen: string[] = [];
    const fetcher = async (url: string, init: RequestInit) => {
      seen.push(url);
      assert.equal(init.redirect, "manual");
      if (url === "https://maps.app.goo.gl/AbCdEf123") return new Response(null, { status: 302, headers: { location: FULL } });
      return new Response("ok", { status: 200 });
    };
    assert.deepEqual(await resolvePlaceInput("https://maps.app.goo.gl/AbCdEf123", { fetch: fetcher }), { ok: true, id: "15393184993623242602" });
    assert.deepEqual(seen, ["https://maps.app.goo.gl/AbCdEf123"]);
    assert.deepEqual(await resolvePlaceInput("ChIJN1t_tDeuEmsRUsoyG83frY4", { fetch: fetcher }), { ok: true, id: "ChIJN1t_tDeuEmsRUsoyG83frY4" });
    assert.deepEqual(await resolvePlaceInput("not a place", { fetch: fetcher }), { ok: false, code: "invalid" });
  });

  it("stops at hosts that are not Google, too many hops and slow answers", async () => {
    const away = async () => new Response(null, { status: 301, headers: { location: "https://evil.example/maps/place/x" } });
    assert.equal(await followMapsLink("https://maps.app.goo.gl/x", { fetch: away }), null);
    const loop = async (url: string) => new Response(null, { status: 302, headers: { location: `${url}x` } });
    assert.equal(await followMapsLink("https://maps.app.goo.gl/x", { fetch: loop }), null);
    const slow = (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      });
    assert.equal(await followMapsLink("https://maps.app.goo.gl/x", { fetch: slow, timeoutMs: 20 }), null);
    const consent = async (url: string) =>
      url.startsWith("https://maps.app.goo.gl") ? new Response(null, { status: 302, headers: { location: `https://consent.google.com/m?continue=${encodeURIComponent(FULL)}` } }) : new Response("", { status: 200 });
    assert.equal(await followMapsLink("https://maps.app.goo.gl/x", { fetch: consent }), FULL);
    assert.deepEqual(await resolvePlaceInput("https://maps.app.goo.gl/x", { fetch: away }), { ok: false, code: "unresolved" });
  });
});

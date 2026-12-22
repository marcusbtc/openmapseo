import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { readBusiness } from "../lib/business.mjs";

const at = (url, body = "") => new JSDOM(`<!doctype html><body>${body}</body>`, { url }).window.document;
const FID = "0x94ce5f8c61020205:0x9ae474c606fef4";
const PLACE = "cid:43598336603127540";
const TITLE = '<div data-attrid="title">Mercado Municipal</div>';
const SEARCH = "https://www.google.com/search?q=mercado+municipal";

test("a Maps profile gives the CID of the open place and its name", () => {
  const url = `https://www.google.com/maps/place/Mercado+Municipal+de+S%C3%A3o+Paulo/@-23.54,-46.62,17z/data=!3m1!4b1!4m6!3m5!1s${FID}!8m2!3d-23.54!4d-46.62`;
  assert.deepEqual(readBusiness(at(url)), { where: "maps", place: PLACE, name: "Mercado Municipal de São Paulo" });
  assert.equal(readBusiness(at(url.replace("www.google.com/maps", "maps.google.com.br/maps")))?.place, PLACE);
});

test("a Maps address with a Place ID or a cid also works, and a missing name stays empty", () => {
  assert.equal(readBusiness(at("https://www.google.com/maps/place/Loja/data=!4m2!3m1!1sChIJN1t_tDeuEmsRUsoyG83frY4"))?.place, "ChIJN1t_tDeuEmsRUsoyG83frY4");
  assert.deepEqual(readBusiness(at(`https://www.google.com/maps/place/data=!4m2!3m1!1s${FID}`)), { where: "maps", place: PLACE, name: "" });
});

test("a Maps list, a plain map and a city have no business to analyze", () => {
  for (const path of ["maps", "maps/search/dentista/@-25.4,-49.2,14z", "maps/place/Curitiba/@-25.4,-49.2,11z"]) {
    assert.equal(readBusiness(at(`https://www.google.com/${path}`)), null, path);
  }
});

test("Search gives the business of the side panel", () => {
  const side = `<div id="rhs">${TITLE}<div data-fid="${FID}"></div><div data-fid="${FID}"></div></div>`;
  assert.deepEqual(readBusiness(at(SEARCH, side)), { where: "search", place: PLACE, name: "Mercado Municipal" });
  const linked = `<div id="rhs">${TITLE}<a href="/search?ludocid=43598336603127540">Avaliações</a></div>`;
  assert.equal(readBusiness(at(SEARCH, linked))?.place, PLACE);
});

test("Search without one clear business shows nothing", () => {
  const cases = {
    "no side panel": `<div data-fid="${FID}"></div>`,
    "no title": `<div id="rhs"><div data-fid="${FID}"></div></div>`,
    "a person or a film": `<div id="rhs">${TITLE}</div>`,
    "two businesses": `<div id="rhs">${TITLE}<div data-fid="${FID}"></div><div data-fid="0x1:0x5f5e0ff1"></div></div>`,
  };
  for (const [name, body] of Object.entries(cases)) assert.equal(readBusiness(at(SEARCH, body)), null, name);
});

test("other sites and other Google pages are ignored", () => {
  for (const url of ["https://google.com.evil.example/maps/place/X/data=!1s0x1:0x5f5e0ff1", `https://www.google.com/imgres?x=${FID}`, "https://business.google.com/"]) assert.equal(readBusiness(at(url)), null, url);
});

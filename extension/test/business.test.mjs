import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { readBusiness } from "../lib/business.mjs";

const at = (url, body = "") => new JSDOM(`<!doctype html><body>${body}</body>`, { url }).window.document;
const FID = "0x94ce5f8c61020205:0x9ae474c606fef4";
const PLACE = "cid:43598336603127540";
const TITLE = '<div data-attrid="title">Mercado Municipal</div>';
const SEARCH = "https://www.google.com/search?q=mercado+municipal";

const CATEGORY = '<button jsaction="pane.x.category">Mercado</button>';
const profile = (name, sign = CATEGORY) => `<div role="main"><div id="scroll"><div id="photo"><button></button></div><div id="header"><div><h1><span></span>${name}</h1></div>${sign.includes("data-item-id") ? "" : sign}</div><div role="tablist"></div><div role="region">${sign.includes("data-item-id") ? sign : ""}</div></div></div>`;
const placeUrl = (name) => `https://www.google.com/maps/place/${name}/@-23.54,-46.62,17z/data=!3m1!4b1!4m6!3m5!1s${FID}!8m2!3d-23.54!4d-46.62`;
const read = (url, body) => {
  const { before, ...business } = readBusiness(at(url, body)) ?? {};
  return { ...business, before: before?.id };
};

test("a Maps profile gives the CID, the name on the screen and the place above that name", () => {
  const url = placeUrl("Mercado+Municipal+de+S%C3%A3o+Paulo");
  const body = profile("Mercado Municipal de São Paulo");
  assert.deepEqual(read(url, body), { where: "maps", place: PLACE, name: "Mercado Municipal de São Paulo", confirmed: true, before: "header" });
  assert.equal(read(url.replace("www.google.com/maps", "maps.google.com.br/maps"), body).place, PLACE);
});

test("a Maps address with a Place ID or without a name also works", () => {
  assert.equal(read("https://www.google.com/maps/place/Loja/data=!4m2!3m1!1sChIJN1t_tDeuEmsRUsoyG83frY4", profile("Loja")).place, "ChIJN1t_tDeuEmsRUsoyG83frY4");
  const nameless = read(`https://www.google.com/maps/place/data=!4m2!3m1!1s${FID}`, profile("Loja"));
  assert.deepEqual([nameless.place, nameless.confirmed], [PLACE, false]);
});

test("a phone, a website, opening hours or an unclaimed profile also mark a business", () => {
  for (const id of ["phone:tel:0800", "authority", "oh", "merchant"]) assert.equal(read(placeUrl("Loja"), profile("Loja", `<button data-item-id="${id}"></button>`)).before, "header", id);
});

test("a Maps list, a plain map, a city, a street and a profile that has not loaded show nothing", () => {
  const feed = '<div role="main"><h1>Resultados</h1><div role="feed"></div></div>';
  for (const path of ["maps", "maps/search/dentista/@-25.4,-49.2,14z", "maps/dir/A/B"]) assert.equal(readBusiness(at(`https://www.google.com/${path}`, feed + profile("Loja"))), null, path);
  assert.equal(readBusiness(at(placeUrl("Curitiba"), profile("Curitiba", ""))), null);
  assert.equal(readBusiness(at(placeUrl("Rua+A,+10"), profile("Rua A, 10", '<button data-item-id="address"></button>'))), null);
  assert.equal(readBusiness(at(placeUrl("Loja"))), null);
  assert.equal(readBusiness(at(placeUrl("Loja"), feed)), null);
});

test("next to a result list, the open profile is the one that counts", () => {
  const feed = '<div role="main"><h1>Resultados</h1><div role="feed"></div></div>';
  assert.equal(read(placeUrl("Loja"), feed + profile("Loja")).name, "Loja");
  assert.equal(read(placeUrl("Loja+Nova"), profile("Loja Nova") + profile("Loja Antiga")).name, "Loja Nova");
  assert.equal(read(placeUrl("Loja+Nova"), profile("Loja Antiga")).confirmed, false);
});

test("Search gives the business of the side panel", () => {
  const side = `<div id="rhs">${TITLE}<div data-fid="${FID}"></div><div data-fid="${FID}"></div></div>`;
  assert.deepEqual(read(SEARCH, side.replace("<div data-attrid", '<div id="title" data-attrid')), { where: "search", place: PLACE, name: "Mercado Municipal", confirmed: true, before: "title" });
  assert.equal(read(SEARCH, side.replace('<div id="rhs">', '<div id="rhs"><div id="openmapseo-panel"></div>').replace("<div data-attrid", '<div id="title" data-attrid')).before, "title");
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

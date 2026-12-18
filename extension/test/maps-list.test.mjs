import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { JSDOM } from "jsdom";
import { CAP_DEFAULT, CAP_MAX, clampCap, collect, csvName, listCsv, parseFeed, sendable } from "../lib/maps-list.mjs";
import { allowedBody } from "../lib/api.mjs";
import { EN_TEXTS } from "../lib/popup-model.mjs";

function fixture(name) {
  return new JSDOM(readFileSync(new URL(`./fixtures/maps-list-${name}.html`, import.meta.url), "utf8"), { url: "https://www.google.com/maps/search/x" }).window.document;
}

function catalog(locale) {
  return JSON.parse(readFileSync(new URL(`../_locales/${locale}/messages.json`, import.meta.url), "utf8"));
}

test("a real Portuguese result list gives every business once with its fields", () => {
  const items = parseFeed(fixture("pt"));
  assert.equal(items.length, 34);
  assert.deepEqual(items[0], {
    name: "Dentista 24h | Elo Dent | Clínica Odontológica | Dentista em Goiânia GO | Implante Dentário",
    rating: 4.8,
    reviewCount: 156,
    category: "Dentista",
    address: "Avenida São Luiz, 597 Qd 01 - Lt 29 NR 597",
    phone: "+55 62 98446-9382",
    website: "https://elodent.com.br/",
    mapsLink: "https://www.google.com/maps/search/?api=1&query=Dentista%2024h%20%7C%20Elo%20Dent%20%7C%20Cl%C3%ADnica%20Odontol%C3%B3gica%20%7C%20Dentista%20em%20Goi%C3%A2nia%20GO%20%7C%20Implante%20Dent%C3%A1rio&query_place_id=ChIJu65Fhcf3XpMRG3cLwMaWzKg",
    cid: "12163262473990534939",
    placeId: "ChIJu65Fhcf3XpMRG3cLwMaWzKg",
  });
  assert.equal(items[1].name, "Odonto Oriente");
  assert.equal(items[1].rating, 5);
  assert.equal(items[1].reviewCount, 199);
  for (const item of items) {
    assert.ok(item.name.length > 0);
    assert.match(item.cid, /^\d+$/);
    assert.match(item.placeId, /^ChI/);
    assert.match(item.mapsLink, /^https:\/\/www\.google\.com\/maps\//);
  }
});

test("a real English list skips ad links as websites, reads thousands and keeps the category apart from the price", () => {
  const items = parseFeed(fixture("en"));
  assert.equal(items.length, 36);
  const sponsored = items.find((item) => item.name === "Benjamin Franklin Plumbing of North Austin");
  assert.equal(sponsored.website, "");
  assert.equal(sponsored.reviewCount, 1340);
  assert.equal(sponsored.phone, "(737) 331-0889");
  assert.equal(sponsored.category, "Plumber");
  assert.equal(sponsored.address, "2000 Windy Terrace");
  const priced = items.find((item) => item.name === "Benjamin Franklin Plumbing of Central Austin");
  assert.equal(priced.category, "Plumber");
  assert.equal(priced.address, "1029 Reinli St Ste 4");
  assert.equal(priced.rating, 4.7);
  assert.equal(priced.cid, "12569302957943702025");
  assert.equal(items.find((item) => item.name.startsWith("Radiant Plumbing"))?.reviewCount, 18379);
  assert.ok(items.every((item) => item.website === "" || /^https?:\/\//.test(item.website)));
  assert.ok(items.every((item) => !/google\./.test(item.website)));
});

test("a real Spanish list handles a business with no reviews, no address and no phone", () => {
  const items = parseFeed(fixture("es"));
  assert.equal(items.length, 48);
  const unrated = items.find((item) => item.name === "Farmacia La Esperanza");
  assert.equal(unrated.rating, null);
  assert.equal(unrated.reviewCount, 0);
  assert.equal(unrated.category, "Farmacia");
  assert.equal(unrated.address, "001227, Acá Verá 965 casi");
  assert.equal(unrated.phone, "0982 767085");
  assert.equal(unrated.cid, "3916904887755722332");
  const bare = items.find((item) => item.name === "Farmacia Cousirat");
  assert.equal(bare.rating, 5);
  assert.equal(bare.reviewCount, 1);
  assert.equal(bare.category, "Farmacia");
  assert.equal(bare.address, "");
  assert.equal(bare.phone, "");
});

test("a real food list without phone or website on the cards leaves them empty and skips the description line", () => {
  const items = parseFeed(fixture("food-pt"));
  assert.equal(items.length, 31);
  assert.deepEqual(
    [items[0].name, items[0].rating, items[0].reviewCount, items[0].category, items[0].address, items[0].phone, items[0].website, items[0].cid],
    ["Padaria Bella Paulista", 4.5, 57840, "Padaria", "Rua Haddock Lobo, 354", "", "", "15577892390432550340"],
  );
  assert.ok(items.every((item) => item.phone === "" && item.website === ""));
  assert.ok(items.every((item) => !/menu|restaurante com/i.test(item.address)));
});

test("a card without Maps identifiers is kept once by name and address", () => {
  const doc = new JSDOM(
    `<div role="feed"><div role="article" aria-label="Loja Sem Link"><div class="W4Efsd"><span><span>Loja</span></span><span> <span>·</span> <span>Rua A, 1</span></span></div></div><div role="article" aria-label="Loja Sem Link"><div class="W4Efsd"><span><span>Loja</span></span><span> <span>·</span> <span>Rua A, 1</span></span></div></div><div role="article" aria-label="Loja Sem Link"><div class="W4Efsd"><span><span>Loja</span></span><span> <span>·</span> <span>Rua B, 2</span></span></div></div></div>`,
  ).window.document;
  const items = parseFeed(doc);
  assert.deepEqual(
    items.map((item) => [item.name, item.address, item.cid, item.placeId, item.mapsLink]),
    [
      ["Loja Sem Link", "Rua A, 1", null, null, ""],
      ["Loja Sem Link", "Rua B, 2", null, null, ""],
    ],
  );
});

test("the cap defaults to 60 and stays between 1 and 120", () => {
  assert.equal(CAP_DEFAULT, 60);
  assert.equal(CAP_MAX, 120);
  assert.equal(clampCap("20"), 20);
  assert.equal(clampCap(500), 120);
  assert.equal(clampCap(0), 1);
  assert.equal(clampCap("abc"), 60);
});

test("the CSV is UTF-8 with BOM, localized headers, quoted cells and no formulas", () => {
  const items = [
    { name: "=HYPERLINK(\"x\")", rating: 4.5, reviewCount: 12, category: "Padaria", address: "Rua \"A\", 1", phone: "+55 11 3333-4444", website: "https://padaria.example/", mapsLink: "https://www.google.com/maps?cid=1", cid: "1", placeId: null },
  ];
  const pt = catalog("pt_BR");
  const csv = listCsv(items, pt);
  assert.ok(csv.startsWith("\uFEFF"));
  const lines = csv.slice(1).split("\r\n");
  assert.equal(lines[0], [pt.csv_name, pt.csv_rating, pt.csv_reviews, pt.csv_category, pt.csv_address, pt.csv_phone, pt.csv_website, pt.csv_maps, pt.csv_cid, pt.csv_place].map((t) => `"${t.message}"`).join(","));
  assert.notEqual(pt.csv_name.message, EN_TEXTS.csv_name.message);
  assert.equal(lines[1], `"'=HYPERLINK(""x"")","4.5","12","Padaria","Rua ""A"", 1","+55 11 3333-4444","https://padaria.example/","https://www.google.com/maps?cid=1","1",""`);
  assert.equal(lines[2], "");
  assert.equal(lines.length, 3);
});

function fakeFeed(total, perScroll) {
  let shown = perScroll;
  const scrolls = [];
  const feed = {
    scrollHeight: 1000,
    clientHeight: 500,
    set scrollTop(value) {
      scrolls.push(value);
      shown = Math.min(total, shown + perScroll);
    },
    get scrollTop() {
      return 0;
    },
  };
  const items = () => Array.from({ length: shown }, (_, i) => ({ name: `B${i}`, cid: String(i) }));
  return { feed, items, scrolls };
}

test("collect scrolls the feed until it has the cap, then stops", async () => {
  const { feed, items, scrolls } = fakeFeed(200, 20);
  const progress = [];
  const result = await collect({ cap: 60, feed: () => feed, read: items, ended: () => false, wait: async () => {}, onProgress: (n) => progress.push(n) });
  assert.equal(result.length, 60);
  assert.equal(scrolls.length, 2);
  assert.deepEqual(progress, [20, 40, 60]);
});

test("collect stops at the end of the list and when nothing new loads", async () => {
  const end = fakeFeed(30, 20);
  let ended = false;
  const done = await collect({ cap: 120, feed: () => end.feed, read: end.items, ended: () => ended, wait: async () => { ended = end.items().length >= 30; } });
  assert.equal(done.length, 30);
  const stuck = fakeFeed(20, 0);
  const stalled = await collect({ cap: 120, feed: () => stuck.feed, read: () => Array.from({ length: 5 }, (_, i) => ({ name: `S${i}` })), ended: () => false, wait: async () => {}, stalls: 3 });
  assert.equal(stalled.length, 5);
  assert.equal(stuck.scrolls.length, 3);
  const cancelled = fakeFeed(200, 20);
  let calls = 0;
  const stopped = await collect({ cap: 120, feed: () => cancelled.feed, read: cancelled.items, ended: () => false, wait: async () => {}, cancelled: () => ++calls > 2 });
  assert.ok(stopped.length < 120);
});

test("every parsed real list can be sent as is, and a card with markup in its text is left out", () => {
  for (const name of ["pt", "en", "es"]) {
    const items = parseFeed(fixture(name));
    assert.deepEqual(sendable(items), items);
    assert.equal(allowedBody({ search: "x", items: sendable(items) }), true, name);
  }
  const odd = [{ name: "<b>Loja</b>", address: "" }, { name: "Loja", address: "Rua 1" }];
  assert.deepEqual(sendable(odd), [odd[1]]);
});

test("the CSV file is named after the search", () => {
  assert.equal(csvName("dentista goiânia"), "maps-dentista-goiania.csv");
  assert.equal(csvName(null), "maps-list.csv");
});

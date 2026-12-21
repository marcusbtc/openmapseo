import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { AttributeMeta } from "@/platform/google-business/location-fields";

import { changedAttributeLines, editLines, editProblem, fieldDiffs, needsReverification, readFieldsInput, wantedValues } from "./model";

const ADDRESS = { regionCode: "BR", languageCode: "pt-BR", addressLines: ["Rua A, 10"], locality: "São Paulo", administrativeArea: "SP", postalCode: "01000-000" };
const AREA = { businessType: "CUSTOMER_AND_BUSINESS_LOCATION" as const, regionCode: "BR", places: [{ placeName: "Pinheiros", placeId: "ChIJ1" }, { placeName: "Moema", placeId: "ChIJ2" }] };
const LIVE = { title: "Padaria Bella", address: ADDRESS, serviceArea: AREA, attributes: [{ name: "attributes/has_wifi", values: [true] }, { name: "attributes/url_menu", uriValues: [{ uri: "https://bella.example/menu" }] }] };

const META: AttributeMeta[] = [
  { name: "attributes/has_wifi", valueType: "BOOL", label: "Wi-Fi", group: "Amenities", repeatable: false, choices: [] },
  { name: "attributes/url_menu", valueType: "URL", label: "Menu", group: "Links", repeatable: false, choices: [] },
  { name: "attributes/wheelchair", valueType: "ENUM", label: "Wheelchair", group: "Access", repeatable: false, choices: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] },
  { name: "attributes/pay", valueType: "REPEATED_ENUM", label: "Payments", group: "Payments", repeatable: true, choices: [{ value: "pix", label: "Pix" }, { value: "cash", label: "Cash" }] },
];

function read(raw: unknown) {
  const r = readFieldsInput(raw);
  assert.ok(r.ok, JSON.stringify(r));
  return r.input;
}

const code = (raw: unknown) => {
  const r = readFieldsInput(raw);
  return r.ok ? "ok" : r.error;
};

describe("profile edit: address and service area", () => {
  it("reads an address, keeps the country and language from Google, and warns about re-verification", () => {
    const input = read({ address: { addressLines: " Rua B, 20 \n\n Sala 3 ", locality: "São Paulo", administrativeArea: "SP", postalCode: "01000-001" } });
    const wanted = wantedValues(input, LIVE);
    assert.deepEqual(wanted.address, { regionCode: "BR", languageCode: "pt-BR", postalCode: "01000-001", administrativeArea: "SP", locality: "São Paulo", addressLines: ["Rua B, 20", "Sala 3"] });
    const diffs = fieldDiffs(LIVE, wanted);
    assert.deepEqual(diffs.map((d) => d.field), ["address"]);
    assert.equal(needsReverification(diffs), true);
  });

  it("refuses an address without a street line or with lines that are too long", () => {
    assert.equal(code({ address: { addressLines: ["  "], locality: "X" } }), "address_empty");
    assert.equal(code({ address: { addressLines: ["x".repeat(81)] } }), "address_long");
    assert.equal(code({ address: { addressLines: ["a", "b", "c", "d", "e", "f"] } }), "address_long");
    assert.equal(code({ hideAddress: "yes" }), "address_invalid");
  });

  it("hides the address of a business that serves an area, which clears the address", () => {
    const input = read({ hideAddress: true });
    assert.equal(editProblem(input, LIVE, []), null);
    const diffs = fieldDiffs(LIVE, wantedValues(input, LIVE));
    assert.deepEqual(
      diffs.map((d) => [d.field, d.after]),
      [
        ["address", null],
        ["serviceArea", { ...AREA, businessType: "CUSTOMER_LOCATION_ONLY" }],
      ],
    );
    assert.equal(needsReverification(diffs), true);
  });

  it("refuses to hide the address when there is no service area to show instead", () => {
    assert.equal(editProblem(read({ hideAddress: true }), { ...LIVE, serviceArea: null }, []), "area_needed");
    assert.equal(editProblem(read({ keepServiceAreas: [] }), { ...LIVE, address: null, serviceArea: { ...AREA, businessType: "CUSTOMER_LOCATION_ONLY" } }, []), "area_needed");
  });

  it("shows a hidden address again only with an address", () => {
    const hidden = { ...LIVE, address: null, serviceArea: { ...AREA, businessType: "CUSTOMER_LOCATION_ONLY" as const } };
    assert.equal(editProblem(read({ hideAddress: false }), hidden, []), "address_empty");
    const input = read({ hideAddress: false, address: { addressLines: ["Rua C, 30"], locality: "São Paulo" } });
    assert.equal(editProblem(input, hidden, []), null);
    const wanted = wantedValues(input, hidden);
    assert.deepEqual((wanted.serviceArea as { businessType: string }).businessType, "CUSTOMER_AND_BUSINESS_LOCATION");
    assert.deepEqual((wanted.address as { addressLines: string[] }).addressLines, ["Rua C, 30"]);
  });

  it("removes service areas but never adds an unknown one", () => {
    const input = read({ keepServiceAreas: ["ChIJ2"] });
    assert.equal(editProblem(input, LIVE, []), null);
    const diffs = fieldDiffs(LIVE, wantedValues(input, LIVE));
    assert.deepEqual(diffs.map((d) => d.field), ["serviceArea"]);
    assert.deepEqual(editLines("serviceArea", diffs[0]!.after), ["Moema"]);
    assert.equal(needsReverification(diffs), false);
    assert.equal(editProblem(read({ keepServiceAreas: ["Lisboa"] }), LIVE, []), "area_unknown");
    assert.deepEqual(wantedValues(read({ keepServiceAreas: [] }), LIVE).serviceArea, null);
  });
});

describe("profile edit: attributes", () => {
  it("sets a yes/no, a choice, a link and a multi-choice, and clears one", () => {
    const input = read({ attributes: { "attributes/has_wifi": false, wheelchair: "yes", "attributes/url_menu": "bella.example/menu2", "attributes/pay": ["pix"] } });
    assert.equal(editProblem(input, LIVE, META), null);
    const wanted = wantedValues(input, LIVE, META);
    assert.deepEqual(wanted.attributes, [
      { name: "attributes/has_wifi", values: [false] },
      { name: "attributes/pay", repeatedEnumValue: { setValues: ["pix"], unsetValues: ["cash"] } },
      { name: "attributes/url_menu", uriValues: [{ uri: "https://bella.example/menu2" }] },
      { name: "attributes/wheelchair", values: ["yes"] },
    ]);
    const diffs = fieldDiffs(LIVE, wanted);
    assert.deepEqual(diffs.map((d) => d.field), ["attributes"]);
    assert.equal(needsReverification(diffs), false);
    const labels = new Map(META.map((m) => [m.name, m.label]));
    assert.deepEqual(changedAttributeLines(diffs[0]!.before, diffs[0]!.after, labels), {
      before: ["Wi-Fi: true", "Menu: https://bella.example/menu"],
      after: ["Wi-Fi: false", "Payments: pix", "Menu: https://bella.example/menu2", "Wheelchair: yes"],
    });
    const cleared = wantedValues(read({ attributes: { "attributes/url_menu": null } }), LIVE, META);
    assert.deepEqual(cleared.attributes, [{ name: "attributes/has_wifi", values: [true] }]);
  });

  it("refuses attributes Google does not offer and values of the wrong kind", () => {
    assert.equal(code({ attributes: { "bad name!": true } }), "attribute_invalid");
    assert.equal(code({ attributes: [] }), "attribute_invalid");
    assert.equal(editProblem(read({ attributes: { has_pool: true } }), LIVE, META), "attribute_unknown");
    assert.equal(editProblem(read({ attributes: { has_wifi: "yes" } }), LIVE, META), "attribute_value");
    assert.equal(editProblem(read({ attributes: { wheelchair: "maybe" } }), LIVE, META), "attribute_value");
    assert.equal(editProblem(read({ attributes: { pay: ["card"] } }), LIVE, META), "attribute_value");
    assert.equal(editProblem(read({ attributes: { url_menu: "ftp://x" } }), LIVE, META), "attribute_url");
    assert.equal(editProblem(read({ attributes: { has_wifi: true } }), { ...LIVE, attributes: undefined }, META), "attributes_unreadable");
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { attributesPatch, displayLines, fieldKey, locationEditPatch, locationPatch, maskFields, readAttributeMetadata, readFieldValues, readServiceArea, refusalKind, sameValue } from "./location-fields";
import { BUSINESS_INFO_V1, businessInfoBase, LocationFieldsError, locationFieldsClient, searchCategories } from "./location-fields-api";

const LOCATION = {
  name: "locations/222",
  title: "Padaria Bella",
  phoneNumbers: { primaryPhone: "(11) 4000-1000", additionalPhones: ["11 4000-2000"] },
  websiteUri: "https://bella.example/",
  storefrontAddress: { regionCode: "BR", addressLines: ["Rua A, 10"], locality: "São Paulo", administrativeArea: "SP", postalCode: "01000-000" },
  categories: { primaryCategory: { name: "categories/gcid:bakery", displayName: "Bakery" }, additionalCategories: [{ name: "categories/gcid:cafe", displayName: "Cafe" }] },
  regularHours: { periods: [{ openDay: "MONDAY", openTime: { hours: 8 }, closeDay: "MONDAY", closeTime: { hours: 18 } }] },
  profile: { description: "Fresh bread every day." },
  openInfo: { status: "OPEN" },
  metadata: { hasGoogleUpdated: false },
};

describe("location fields: diffing per field", () => {
  const values = readFieldValues(LOCATION);

  it("reads every protected field from a location", () => {
    assert.equal(values.title, "Padaria Bella");
    assert.equal(values.website, "https://bella.example/");
    assert.equal(values.description, "Fresh bread every day.");
    assert.equal(values.openStatus, "OPEN");
    assert.deepEqual(displayLines("categories", values.categories), ["Bakery", "Cafe"]);
    assert.deepEqual(displayLines("phone", values.phone), ["(11) 4000-1000", "11 4000-2000"]);
    assert.deepEqual(displayLines("hours", values.hours), ["MONDAY 08:00-18:00"]);
  });

  it("ignores formatting that does not change the value", () => {
    assert.ok(sameValue("title", "Padaria  Bella ", "Padaria Bella"));
    assert.ok(sameValue("website", "https://BELLA.example", "https://bella.example/"));
    assert.ok(sameValue("phone", { primaryPhone: "+55 11 4000 1000" }, { primaryPhone: "+55 (11) 4000-1000" }));
    assert.ok(sameValue("categories", { primaryCategory: { name: "a" }, additionalCategories: [{ name: "c" }, { name: "b" }] }, { primaryCategory: { name: "a", displayName: "A" }, additionalCategories: [{ name: "b" }, { name: "c" }] }));
    const twoDays = (first: string) => ({ periods: [first, first === "MONDAY" ? "TUESDAY" : "MONDAY"].map((openDay) => ({ openDay, openTime: { hours: 8, minutes: 0 }, closeTime: { hours: 18 } })) });
    assert.ok(sameValue("hours", twoDays("TUESDAY"), twoDays("MONDAY")));
    assert.equal(fieldKey("title", null), fieldKey("title", undefined));
  });

  it("sees a real change in each field", () => {
    assert.ok(!sameValue("title", "Padaria Bella", "Padaria Bela"));
    assert.ok(!sameValue("phone", values.phone, { primaryPhone: "(11) 4000-9999", additionalPhones: ["11 4000-2000"] }));
    assert.ok(!sameValue("categories", values.categories, { primaryCategory: { name: "categories/gcid:cafe" }, additionalCategories: [] }));
    assert.ok(!sameValue("hours", values.hours, { periods: [{ openDay: "MONDAY", openTime: { hours: 9 }, closeTime: { hours: 18 } }] }));
    assert.ok(!sameValue("address", values.address, { ...(values.address as object), addressLines: ["Rua B, 20"] }));
    assert.ok(!sameValue("openStatus", "OPEN", "CLOSED_PERMANENTLY"));
    assert.ok(!sameValue("description", "a", null));
    assert.ok(!sameValue("attributes", [{ name: "attributes/has_wifi", values: [true] }], [{ name: "attributes/has_wifi", values: [false] }]));
  });

  it("maps Google's field masks to protected fields", () => {
    assert.deepEqual(maskFields("phoneNumbers.primaryPhone,regularHours,metadata.mapsUri,profile.description"), ["phone", "hours", "description"]);
    assert.deepEqual(maskFields(undefined), []);
  });

  it("builds the patch that writes one field back", () => {
    assert.deepEqual(locationPatch("phone", values.phone), { mask: "phoneNumbers", body: { phoneNumbers: { primaryPhone: "(11) 4000-1000", additionalPhones: ["11 4000-2000"] } } });
    assert.deepEqual(locationPatch("description", "x"), { mask: "profile.description", body: { profile: { description: "x" } } });
    assert.deepEqual(locationPatch("categories", values.categories).body, { categories: { primaryCategory: { name: "categories/gcid:bakery" }, additionalCategories: [{ name: "categories/gcid:cafe" }] } });
    assert.deepEqual(locationPatch("website", null), { mask: "websiteUri", body: {} });
  });

  it("patches only the attributes that differ, clearing the ones that were added", () => {
    const approved = [{ name: "attributes/has_wifi", values: [true] }, { name: "attributes/pay_pix", values: [true] }];
    const live = [{ name: "attributes/has_wifi", values: [false] }, { name: "attributes/pay_pix", values: [true] }, { name: "attributes/has_parking", values: [true] }];
    const patch = attributesPatch("locations/222", approved, live);
    assert.deepEqual(patch, { mask: "attributes/has_parking,attributes/has_wifi", body: { name: "locations/222/attributes", attributes: [{ name: "attributes/has_wifi", values: [true] }] } });
    assert.equal(attributesPatch("locations/222", approved, approved), null);
  });
});

type Call = { method: string; url: string; body: unknown };

function mockGoogle(answers: Record<string, { status: number; body: unknown }>) {
  const calls: Call[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    calls.push({ method: init.method ?? "GET", url, body: init.body ? JSON.parse(String(init.body)) : null });
    const key = Object.keys(answers).find((k) => `${init.method ?? "GET"} ${url}`.startsWith(k));
    const answer = key ? answers[key]! : { status: 404, body: { error: { message: "missing" } } };
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  };
  return { calls, fetch };
}

describe("location fields: Google client", () => {
  it("only accepts a loopback override for the API address", () => {
    assert.equal(businessInfoBase("http://127.0.0.1:3173/v1"), "http://127.0.0.1:3173/v1");
    assert.equal(businessInfoBase("http://localhost:9999/v1/"), "http://localhost:9999/v1");
    assert.equal(businessInfoBase("https://evil.example/v1"), BUSINESS_INFO_V1);
    assert.equal(businessInfoBase("http://10.0.0.1/v1"), BUSINESS_INFO_V1);
    assert.equal(businessInfoBase(""), BUSINESS_INFO_V1);
  });

  it("reads Google's suggested values and the fields still pending", async () => {
    const base = "http://127.0.0.1:1/v1";
    const google = mockGoogle({
      [`GET ${base}/locations/222?`]: { status: 200, body: { ...LOCATION, metadata: { hasGoogleUpdated: true } } },
      [`GET ${base}/locations/222/attributes`]: { status: 200, body: { attributes: [{ name: "attributes/has_wifi", valueType: "BOOL", values: [true] }] } },
      [`GET ${base}/locations/222:getGoogleUpdated`]: { status: 200, body: { location: { ...LOCATION, phoneNumbers: { primaryPhone: "(11) 5555-0000" } }, diffMask: "phoneNumbers.primaryPhone", pendingMask: "profile.description" } },
    });
    const live = await locationFieldsClient({ token: "t", location: "accounts/111/locations/222", fetch: google.fetch, base }).read();
    assert.deepEqual(live.googleFields, ["phone"]);
    assert.deepEqual(live.pendingFields, ["description"]);
    assert.deepEqual(live.google.phone, { primaryPhone: "(11) 5555-0000", additionalPhones: [] });
    assert.equal(live.attributesRead, true);
    assert.deepEqual(live.values.attributes, [{ name: "attributes/has_wifi", values: [true] }]);
  });

  it("keeps reading when the attributes call is refused, and maps Google errors to codes with Google's text", async () => {
    const base = "http://127.0.0.1:1/v1";
    const google = mockGoogle({
      [`GET ${base}/locations/222?`]: { status: 200, body: LOCATION },
      [`GET ${base}/locations/222/attributes`]: { status: 400, body: { error: { message: "no attributes" } } },
      [`PATCH ${base}/locations/222?updateMask=phoneNumbers`]: { status: 400, body: { error: { message: "Phone number is invalid." } } },
      [`PATCH ${base}/locations/222?updateMask=title`]: { status: 403, body: { error: { message: "denied" } } },
    });
    const client = locationFieldsClient({ token: "t", location: "accounts/111/locations/222", fetch: google.fetch, base });
    assert.equal((await client.read()).attributesRead, false);
    await assert.rejects(client.write("phone", { primaryPhone: "x" }, null), (e: unknown) => e instanceof LocationFieldsError && e.code === "recusado" && e.detail === "Phone number is invalid.");
    await assert.rejects(client.write("title", "x", null), (e: unknown) => e instanceof LocationFieldsError && e.code === "permissao");
    assert.deepEqual(google.calls.at(-2)?.body, { phoneNumbers: { primaryPhone: "x", additionalPhones: [] } });
  });

  it("searches Google's category list by name for the business's country and language", async () => {
    const base = "http://127.0.0.1:1/v1";
    const google = mockGoogle({
      [`GET ${base}/categories?`]: { status: 200, body: { categories: [{ name: "categories/gcid:bakery", displayName: "Padaria" }, { name: "categories/gcid:cake_shop", displayName: "Confeitaria" }, { displayName: "no id" }] } },
    });
    const found = await searchCategories({ token: "t", term: "  pada ", regionCode: "br", languageCode: "pt-BR", fetch: google.fetch, base });
    assert.deepEqual(found, [
      { name: "categories/gcid:bakery", displayName: "Padaria" },
      { name: "categories/gcid:cake_shop", displayName: "Confeitaria" },
    ]);
    const url = new URL(google.calls[0]!.url);
    assert.equal(url.searchParams.get("regionCode"), "BR");
    assert.equal(url.searchParams.get("languageCode"), "pt-BR");
    assert.equal(url.searchParams.get("filter"), "displayName=pada");
    assert.equal(url.searchParams.get("view"), "BASIC");
    assert.deepEqual(await searchCategories({ token: "t", term: " ", regionCode: "BR", languageCode: "pt-BR", fetch: google.fetch, base }), []);
    assert.equal(google.calls.length, 1);
  });
});

describe("location fields: address, service area and attributes", () => {
  it("reads the service area with its business type and places", () => {
    const area = readServiceArea({ businessType: "CUSTOMER_AND_BUSINESS_LOCATION", regionCode: "BR", places: { placeInfos: [{ placeName: "Pinheiros, São Paulo", placeId: "ChIJ1" }, { placeName: "" }] } });
    assert.deepEqual(area, { businessType: "CUSTOMER_AND_BUSINESS_LOCATION", regionCode: "BR", places: [{ placeName: "Pinheiros, São Paulo", placeId: "ChIJ1" }] });
    assert.equal(readServiceArea(undefined), null);
    assert.equal(readServiceArea({ businessType: "OTHER" }), null);
  });

  it("writes an address and a service area in one patch, clearing the address when it is hidden", () => {
    const area = { businessType: "CUSTOMER_LOCATION_ONLY" as const, regionCode: "BR", places: [{ placeName: "Pinheiros", placeId: "ChIJ1" }] };
    assert.deepEqual(locationEditPatch({ address: null, serviceArea: area }), {
      mask: "storefrontAddress,serviceArea",
      body: { serviceArea: { businessType: "CUSTOMER_LOCATION_ONLY", regionCode: "BR", places: { placeInfos: [{ placeName: "Pinheiros", placeId: "ChIJ1" }] } } },
    });
    const address = { regionCode: "BR", addressLines: ["Rua B, 20"], locality: "São Paulo" };
    assert.deepEqual(locationEditPatch({ address }), { mask: "storefrontAddress", body: { storefrontAddress: address } });
  });

  it("reads the attributes Google offers for a business, skipping deprecated ones", () => {
    const list = readAttributeMetadata({
      attributeMetadata: [
        { parent: "attributes/has_wifi", valueType: "BOOL", displayName: "Wi-Fi", groupDisplayName: "Amenities" },
        { parent: "attributes/pay_type", valueType: "REPEATED_ENUM", displayName: "Payments", groupDisplayName: "Payments", valueMetadata: [{ value: "pix", displayName: "Pix" }] },
        { parent: "attributes/url_menu", valueType: "URL", displayName: "Menu link" },
        { parent: "attributes/wheelchair", valueType: "ENUM", displayName: "Wheelchair", valueMetadata: [{ value: "yes", displayName: "Yes" }, { value: "no", displayName: "No" }] },
        { parent: "attributes/old", valueType: "BOOL", displayName: "Old", deprecated: true },
        { valueType: "BOOL" },
      ],
    });
    assert.deepEqual(list.map((a) => [a.name, a.valueType, a.group]), [
      ["attributes/has_wifi", "BOOL", "Amenities"],
      ["attributes/pay_type", "REPEATED_ENUM", "Payments"],
      ["attributes/url_menu", "URL", ""],
      ["attributes/wheelchair", "ENUM", ""],
    ]);
    assert.deepEqual(list[3]!.choices, [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]);
  });

  it("lists the attributes for the primary category and region in the profile language, following pages", async () => {
    const base = "http://127.0.0.1:1/v1";
    const google = mockGoogle({
      [`GET ${base}/attributes?categoryName=categories%2Fgcid%3Abakery&regionCode=BR&languageCode=pt-BR&pageSize=200&pageToken=p2`]: { status: 200, body: { attributeMetadata: [{ parent: "attributes/has_wifi", valueType: "BOOL", displayName: "Wi-Fi" }] } },
      [`GET ${base}/attributes?categoryName=categories%2Fgcid%3Abakery&regionCode=BR&languageCode=pt-BR&pageSize=200`]: { status: 200, body: { attributeMetadata: [{ parent: "attributes/url_menu", valueType: "URL", displayName: "Cardápio" }], nextPageToken: "p2" } },
    });
    const client = locationFieldsClient({ token: "t", location: "accounts/111/locations/222", fetch: google.fetch, base });
    const found = await client.attributeMetadata("pt-BR", { categoryName: "categories/gcid:bakery", regionCode: "BR" });
    assert.deepEqual(found.map((a) => a.name), ["attributes/url_menu", "attributes/has_wifi"]);
    assert.equal(google.calls.length, 2);
  });

  it("asks by location alone when the category or the region is unknown, since Google refuses a language next to the location", async () => {
    const base = "http://127.0.0.1:1/v1";
    const google = mockGoogle({
      [`GET ${base}/attributes?parent=locations%2F222&pageSize=200`]: { status: 200, body: { attributeMetadata: [{ parent: "attributes/has_wifi", valueType: "BOOL", displayName: "Wi-Fi" }] } },
    });
    const client = locationFieldsClient({ token: "t", location: "accounts/111/locations/222", fetch: google.fetch, base });
    const found = await client.attributeMetadata("pt-BR", { categoryName: null, regionCode: "BR" });
    assert.deepEqual(found.map((a) => a.name), ["attributes/has_wifi"]);
  });

  it("reads the service area and the language with the profile", async () => {
    const base = "http://127.0.0.1:1/v1";
    const google = mockGoogle({
      [`GET ${base}/locations/222?`]: { status: 200, body: { ...LOCATION, languageCode: "pt-BR", serviceArea: { businessType: "CUSTOMER_LOCATION_ONLY", places: { placeInfos: [{ placeName: "Moema", placeId: "ChIJ2" }] } } } },
      [`GET ${base}/locations/222/attributes`]: { status: 200, body: { attributes: [] } },
    });
    const live = await locationFieldsClient({ token: "t", location: "accounts/111/locations/222", fetch: google.fetch, base }).read();
    assert.equal(live.languageCode, "pt-BR");
    assert.deepEqual(live.serviceArea, { businessType: "CUSTOMER_LOCATION_ONLY", regionCode: null, places: [{ placeName: "Moema", placeId: "ChIJ2" }] });
    assert.match(google.calls[0]!.url, /serviceArea/);
  });

  it("sends the address and service area together", async () => {
    const base = "http://127.0.0.1:1/v1";
    const google = mockGoogle({ [`PATCH ${base}/locations/222?updateMask=storefrontAddress%2CserviceArea`]: { status: 200, body: {} } });
    const client = locationFieldsClient({ token: "t", location: "accounts/111/locations/222", fetch: google.fetch, base });
    await client.writeLocation({ address: null, serviceArea: { businessType: "CUSTOMER_LOCATION_ONLY", regionCode: null, places: [{ placeName: "Moema", placeId: "ChIJ2" }] } });
    assert.deepEqual(google.calls[0]!.body, { serviceArea: { businessType: "CUSTOMER_LOCATION_ONLY", places: { placeInfos: [{ placeName: "Moema", placeId: "ChIJ2" }] } } });
  });

  it("labels an address and a hidden address", () => {
    assert.deepEqual(displayLines("address", { addressLines: ["Rua B, 20"], locality: "São Paulo", administrativeArea: "SP", postalCode: "01000-000" }), ["Rua B, 20, São Paulo, SP, 01000-000"]);
  });
});

describe("location fields: Google refusals", () => {
  it("names the kind of refusal from Google's reason codes and text", () => {
    assert.equal(refusalKind("Request contains an invalid argument. (ADDRESS_EDIT_CHANGES_COUNTRY)"), "country");
    assert.equal(refusalKind("Invalid argument (PIN_DROP_REQUIRED)"), "pin");
    assert.equal(refusalKind("x (STOREFRONT_REQUIRED_FOR_CATEGORY)"), "storefront");
    assert.equal(refusalKind("x (INVALID_SERVICE_AREA_PLACE_ID)"), "serviceArea");
    assert.equal(refusalKind("x (ATTRIBUTE_INVALID_ENUM_VALUE)"), "attribute");
    assert.equal(refusalKind("The address could not be verified."), "address");
    assert.equal(refusalKind("Phone number is invalid."), null);
    assert.equal(refusalKind(null), null);
  });

  it("keeps Google's reason codes next to its message", async () => {
    const base = "http://127.0.0.1:1/v1";
    const google = mockGoogle({
      [`PATCH ${base}/locations/222?updateMask=storefrontAddress`]: {
        status: 400,
        body: { error: { message: "Request contains an invalid argument.", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "PIN_DROP_REQUIRED" }, { fieldViolations: [{ reason: "PIN_DROP_REQUIRED" }] }] } },
      },
    });
    const client = locationFieldsClient({ token: "t", location: "accounts/111/locations/222", fetch: google.fetch, base });
    await assert.rejects(client.writeLocation({ address: { addressLines: ["x"] } }), (e: unknown) => e instanceof LocationFieldsError && e.detail === "Request contains an invalid argument. (PIN_DROP_REQUIRED)");
  });
});

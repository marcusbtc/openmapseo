import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { firstMissing, HOSTED_NAME, isServerService, listServices, SERVER_VARIABLES, SERVICE_IDS, type ServiceState } from "./services";

const ALL_ON: ServiceState = { google: true, data: "own", ai: { name: "Claude", model: "claude-haiku-5-5" }, email: true };

describe("services of an install", () => {
  it("names what is behind each service that is on", () => {
    const services = listServices(ALL_ON);
    assert.deepEqual(services.map((service) => service.id), [...SERVICE_IDS]);
    assert.ok(services.every((service) => service.on && !service.hosted));
    assert.deepEqual(services.map((service) => service.detail), [null, "DataForSEO", "Claude · claude-haiku-5-5", "Resend"]);
    assert.equal(firstMissing(services), null);
  });

  it("names openmapseo.com for the services that run on an account there", () => {
    const services = listServices({ ...ALL_ON, data: "hosted", ai: "hosted" });
    const hosted = services.filter((service) => service.hosted);
    assert.deepEqual(hosted.map((service) => [service.id, service.on, service.detail]), [["data", true, HOSTED_NAME], ["ai", true, HOSTED_NAME]]);
    assert.equal(firstMissing(services), null);
  });

  it("shows no provider for a service that is off", () => {
    const services = listServices({ google: false, data: null, ai: null, email: false });
    assert.ok(services.every((service) => !service.on && service.detail === null));
  });

  it("asks for Google and ranking data before AI and email", () => {
    const next = (state: Partial<ServiceState>) => firstMissing(listServices({ ...ALL_ON, ...state }))?.id;
    assert.equal(next({ email: false, google: false }), "google");
    assert.equal(next({ email: false, data: null, ai: null }), "data");
    assert.equal(next({ email: false, ai: null }), "ai");
    assert.equal(next({ email: false }), "email");
  });

  it("sends the owner only to variables that .env.example lists", () => {
    const example = readFileSync(new URL("../../../.env.example", import.meta.url), "utf8");
    for (const name of Object.values(SERVER_VARIABLES).flat()) assert.match(example, new RegExp(`^${name}=`, "m"));
    assert.deepEqual(SERVICE_IDS.filter(isServerService), ["google", "data"]);
  });
});

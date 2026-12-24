import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { pointsBack, rating, type CheckResult, type CheckState } from "./analyze";
import { missingFields, openFixes, visualState } from "./fixes";

const IDS = ["nap", "schema", "map", "services", "speed", "https"] as const;
const STATES: CheckState[] = ["ok", "parcial", "falta", "sem_dados"];

const checksIn = (states: readonly CheckState[]): CheckResult[] => IDS.map((id, n) => ({ id, state: states[n]!, detail: "napOk" }));

function everyMix(): CheckState[][] {
  return IDS.reduce<CheckState[][]>((mixes) => mixes.flatMap((mix) => STATES.map((state) => [...mix, state])), [[]]);
}

describe("site audit: what each fix gives back", () => {
  it("the points of the fixes always add up to what is missing from 100", () => {
    for (const states of everyMix()) {
      const checks = checksIn(states);
      const measured = states.some((state) => state !== "sem_dados");
      const total = [...pointsBack(checks).values()].reduce((sum, n) => sum + n, 0);
      assert.equal(total, measured ? 100 - rating(checks) : 0, states.join(","));
    }
  });

  it("lists the biggest gain first and leaves out what is right or has no data", () => {
    const fixes = openFixes(checksIn(["parcial", "ok", "falta", "sem_dados", "falta", "ok"]));
    assert.deepEqual(fixes.map((fix) => fix.check.id), ["speed", "nap", "map"]);
  });

  it("reads the missing contact fields and treats a check that did not run as unknown", () => {
    assert.deepEqual(missingFields({ id: "nap", state: "parcial", detail: "napMissing", values: { missing: "phone,address" } }), ["phone", "address"]);
    assert.deepEqual(missingFields({ id: "nap", state: "ok", detail: "napOk", values: { missing: "" } }), []);
    assert.equal(visualState(undefined), "desconhecido");
  });
});

describe("site audit: every result has its words", () => {
  const DETAILS = ["napOk", "napMissing", "napNoData", "schemaOk", "schemaIncomplete", "schemaOrganization", "schemaMissing", "mapProfile", "mapOk", "mapNoLink", "mapLinkOnly", "mapMissing", "servicesOk", "servicesMissing", "servicesNoData", "speedPsi", "speedTime", "speedNoData", "httpsOk", "httpsMissing", "viewportMissing"];
  const NOTHING_TO_FIX = /Ok$|NoData$|^mapProfile$/;

  it("in the preview, in the detail and in the title of the fix", async () => {
    for (const locale of ["en", "pt-BR", "es"]) {
      const { default: messages } = await import(`../../../messages/${locale}.json`, { with: { type: "json" } });
      const { seen, detail, fix } = messages.app.siteAudit as Record<"seen" | "detail" | "fix", Record<string, string>>;
      for (const key of DETAILS) {
        assert.ok(seen[key], `${locale} seen.${key}`);
        assert.ok(detail[key], `${locale} detail.${key}`);
        if (!NOTHING_TO_FIX.test(key)) assert.ok(fix[key], `${locale} fix.${key}`);
      }
    }
  });
});

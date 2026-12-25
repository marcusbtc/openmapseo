import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkCitation, type Citation, type NapBase } from "./check";
import { fixesOf, laneItems, standingOf } from "./standing";

const NAP: NapBase = { name: "Padaria Bella", address: "Rua Augusta, 100 - São Paulo - SP, 01304-001", phone: "+55 11 4000-1000", city: "São Paulo" };

function listing(directory: string, change: Partial<Citation> = {}): Citation {
  return { directory, directoryName: directory, url: `https://${directory}.example/bella`, title: "Bella", name: true, phone: "confere", address: "confere", source: "pagina", state: "consistente", ...change };
}

const unseenPhone = listing("guiamais", { phone: "ausente", state: "incompleta" });
const otherPhone = listing("apontador", { phone: "diferente", otherPhone: "(11) 3999-0000", state: "divergente" });

describe("citations: standing", () => {
  it("puts every directory on one lane", () => {
    const lanes = laneItems({ citations: [listing("facebook"), unseenPhone, otherPhone], missing: [{ directory: "waze", name: "Waze", signupUrl: "https://waze.example/add" }] });
    assert.deepEqual(Object.entries(lanes).map(([lane, items]) => [lane, items.map((item) => item.id)]), [["match", ["facebook"]], ["confirm", ["guiamais"]], ["different", ["apontador"]], ["missing", ["waze"]]]);
    assert.equal(lanes.missing[0]?.url, "https://waze.example/add");
  });

  it("counts only the listings that match and compares with the previous check", () => {
    const latest = { citations: [listing("facebook"), listing("bing"), unseenPhone], totalDirectories: 16 };
    assert.deepEqual(standingOf(latest, null), { matching: 2, total: 16, change: null });
    assert.deepEqual(standingOf(latest, { citations: [listing("facebook")] }), { matching: 2, total: 16, change: 1 });
  });

  it("lists different details before the ones to confirm, with the reason of each", () => {
    const reasons = (citations: Citation[], nap = NAP) => fixesOf({ citations, nap }).map((fix) => [fix.citation.directory, fix.reasons]);
    assert.deepEqual(reasons([unseenPhone, listing("facebook"), otherPhone]), [["apontador", ["otherPhoneShown"]], ["guiamais", ["phoneUnseen"]]]);
    assert.deepEqual(reasons([{ ...otherPhone, otherPhone: undefined, name: false }]), [["apontador", ["otherPhone", "otherName"]]]);
    assert.deepEqual(reasons([{ ...unseenPhone, address: "ausente" }]), [["guiamais", ["phoneAndAddressUnseen"]]]);
    assert.deepEqual(reasons([{ ...unseenPhone, address: "ausente" }], { ...NAP, phone: null }), [["guiamais", ["addressUnseen"]]]);
  });

  it("keeps the phone a listing shows when it is not the one of the profile", () => {
    const directory = { id: "apontador", name: "Apontador", domains: ["apontador.com.br"], countries: [], signupUrl: "https://apontador.com.br" };
    const found = (snippet: string) => checkCitation(NAP, { directory: directory, result: { url: "https://apontador.com.br/bella", title: "Padaria Bella", snippet } }, null);
    assert.equal(found("Rua Augusta, 100. Tel: (11)  3999-0000")?.otherPhone, "(11) 3999-0000");
    assert.equal(found("Tel: (11) 4000-1000")?.otherPhone, null);
  });
});

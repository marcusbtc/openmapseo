import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { namesOtherBusiness, type NamedBusiness } from "./other-businesses";

const clinic: NamedBusiness = { name: "Moonrise Centro Médico", category: "Medical clinic", city: "Asunción" };
const agency: NamedBusiness = { name: "Every Voice Agency - Modelos", category: "Voice agency", city: "Asunción" };

describe("search terms that name another business of the account", () => {
  const namesOther = namesOtherBusiness(clinic, [agency]);

  it("finds the name in any case, with accents, joined or inside a longer search", () => {
    for (const term of ["every voice", "Évery Voice asunción", "agencia every voice", "everyvoice"]) assert.equal(namesOther(term), true, term);
  });

  it("keeps searches of the business itself, of its services and of its city", () => {
    for (const term of ["moonrise", "centro medico asuncion", "medical clinic", "voice agency", "every clinic", "voice"]) assert.equal(namesOther(term), false, term);
  });

  it("keeps the shared name of two branches", () => {
    const branch = { ...clinic, name: "Moonrise Centro Médico Encarnación", city: "Encarnación" };
    assert.equal(namesOtherBusiness(clinic, [branch])("moonrise centro medico"), false);
  });

  it("keeps everything when the account has one business, or the other name has only common words", () => {
    assert.equal(namesOtherBusiness(clinic, [])("every voice"), false);
    assert.equal(namesOtherBusiness(clinic, [{ name: "The Clinic", category: null, city: null }])("the clinic"), false);
    assert.equal(namesOtherBusiness(clinic, [{ name: "Dental Care Asunción", category: "Dental care", city: "Asunción" }])("dental care near me"), false);
  });
});

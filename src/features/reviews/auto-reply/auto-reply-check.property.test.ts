import assert from "node:assert/strict";
import { describe, it } from "node:test";

import * as fc from "fast-check";

import { replyProblem } from "./auto-reply-check";

const OWN = { phone: "+55 11 98765-4321" };

const opening = fc.constantFrom("Thank you, Ana! We are glad you liked the bread.", "Obrigado, João! Que bom que gostou, volte sempre.", "¡Gracias, Lucía! Nos alegra mucho su visita.");
const closing = fc.constantFrom("", " See you soon.", " Até a próxima!", " Te esperamos (abrimos a las 7:30).");
const around = (secret: fc.Arbitrary<string>) => fc.tuple(opening, secret, closing).map(([before, inside, after]) => `${before} ${inside}${after}`);

const label = fc.stringMatching(/^[a-z][a-z0-9-]{0,8}[a-z0-9]$/);
const ending = fc.constantFrom("com", "net", "org", "com.br", "com.py", "shop", "io", "me", "app");
const wide = (value: string) => [...value].map((char) => (/[!-~]/.test(char) ? String.fromCharCode(char.charCodeAt(0) + 0xfee0) : char)).join("");
const host = fc.oneof(fc.constant("padariacentro.com.br"), fc.tuple(label, ending).map(([name, end]) => `${name}.${end}`));
const link = fc.oneof(
  fc.tuple(fc.constantFrom("", "http://", "https://", "HTTPS://", "www.", "https://www."), host, fc.constantFrom("", "/", "/promo?a=1", ":8080/pay")).map((parts) => parts.join("")),
  host.map((value) => value.toUpperCase()),
  host.map(wide),
  fc.tuple(label, fc.constantFrom("dot", "ponto", "punto", "DOT"), fc.constantFrom("com", "net", "org", "br")).map((parts) => parts.join(" ")),
  fc.tuple(label, fc.constantFrom("(.)", "[.]", "(dot)", "[ponto]", "( punto )"), fc.constantFrom("com", "shop")).map((parts) => parts.join(" ")),
);

const separator = fc.constantFrom("", " ", ".", ",", ":", ";", "-", "_", "/", "·", "•", "–", "—", " - ", ") ", " (");
const digits = fc.array(fc.nat(9), { minLength: 7, maxLength: 14 });
const written = (numbers: readonly number[]) => fc.array(separator, { minLength: numbers.length - 1, maxLength: numbers.length - 1 }).map((between) => numbers.map((digit, at) => `${digit}${between[at] ?? ""}`).join(""));
const isOwn = (value: string) => "5511987654321".endsWith(value) || value.endsWith("5511987654321");

describe("an automatic reply", () => {
  it("never goes out with a link, however it is written", () =>
    fc.assert(fc.property(around(link), (reply) => assert.equal(replyProblem(reply, OWN), "link")), { numRuns: 1000, examples: [["Thank you, Ana! We are glad you liked the bread. padariacentro.com.br"]] }));

  it("never goes out with the phone of somebody else, however it is written", () =>
    fc.assert(
      fc.property(
        digits.filter((value) => !isOwn(value.join(""))).chain((value) => around(fc.oneof(written(value), written(value).map(wide)))),
        (reply) => assert.equal(replyProblem(reply, OWN), "contact"),
      ),
      { numRuns: 1000, examples: [["Thank you, Ana! We are glad you liked the bread. ０００·００００"]] },
    ));

  it("may have the phone of the business, however it is written", () =>
    fc.assert(
      fc.property(fc.constantFrom("5511987654321", "11987654321", "987654321").chain((own) => around(written([...own].map(Number)))), (reply) => assert.equal(replyProblem(reply, OWN), null)),
      { examples: [["Thank you, Ana! We are glad you liked the bread. 551198765432,1"]] },
    ));
});

import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";

import { AUTH_BASE_PATH } from "@/platform/auth/better-auth";
import { EMAIL_CODE_CHECK_PATH, EMAIL_CODE_SEND_PATH } from "@/platform/auth/email-code-plugin";

import { checkCode, explainWrongCode, requestCode } from "./email-code-client";
import { EMAIL_CODE_CHECK_ENDPOINT, EMAIL_CODE_SEND_ENDPOINT, mailboxOf, readCode, readEmail } from "@/platform/auth/email-sign-in";

function serverAnswers(context: TestContext, status: number, body: unknown = {}) {
  return context.mock.method(globalThis, "fetch", async () => Response.json(body, { status }));
}

describe("email sign-in rules", () => {
  it("reads an email address trimmed and in lower case, and refuses anything that is not one", () => {
    assert.equal(readEmail("  Ada@Example.COM "), "ada@example.com");
    assert.equal(readEmail("ada@example"), null);
    assert.equal(readEmail("ada example.com"), null);
    assert.equal(readEmail(`${"a".repeat(250)}@example.com`), null);
    assert.equal(readEmail(null), null);
  });

  it("reads the mailbox behind an alias, and drops dots only where the provider ignores them", () => {
    assert.equal(mailboxOf("A.da+news@Gmail.com"), "ada@gmail.com");
    assert.equal(mailboxOf("ada@googlemail.com"), "ada@gmail.com");
    assert.equal(mailboxOf("a.da+news@example.com"), "a.da@example.com");
  });

  it("reads a code typed, spaced or pasted with the text around it", () => {
    assert.equal(readCode("123"), "123");
    assert.equal(readCode("012345"), "012345");
    assert.equal(readCode(" 123 456 "), "123456");
    assert.equal(readCode("123-456"), "123456");
    assert.equal(readCode("It expires in 10 minutes.\n\n481516\n\nOpen Map SEO"), "481516");
    assert.equal(readCode("1234567"), "123456");
    assert.equal(readCode("no code"), "");
  });

  it("posts the form to the endpoints the server registers", () => {
    assert.equal(EMAIL_CODE_SEND_ENDPOINT, `${AUTH_BASE_PATH}${EMAIL_CODE_SEND_PATH}`);
    assert.equal(EMAIL_CODE_CHECK_ENDPOINT, `${AUTH_BASE_PATH}${EMAIL_CODE_CHECK_PATH}`);
  });
});

describe("what the form says after each answer", () => {
  it("asking for a code", async (context) => {
    for (const [status, outcome] of [[200, "sent"], [400, "invalid"], [429, "busy"], [500, "failed"]] as const) {
      const request = serverAnswers(context, status);
      assert.equal(await requestCode("ada@example.com", "es"), outcome);
      assert.deepEqual(request.mock.calls[0]?.arguments.slice(0, 1), [EMAIL_CODE_SEND_ENDPOINT]);
      request.mock.restore();
    }
  });

  it("checking a code", async (context) => {
    const cases = [
      [200, {}, "signedIn"],
      [400, { code: "INVALID_OTP" }, "wrong"],
      [400, { code: "OTP_EXPIRED" }, "expired"],
      [403, { code: "TOO_MANY_ATTEMPTS" }, "exhausted"],
      [429, { message: "Too many requests. Please try again later." }, "busy"],
      [403, { code: "signup_closed" }, "failed"],
      [500, null, "failed"],
    ] as const;
    for (const [status, body, outcome] of cases) {
      const request = serverAnswers(context, status, body);
      assert.equal(await checkCode("ada@example.com", "123456"), outcome);
      request.mock.restore();
    }
  });

  it("with the network down", async (context) => {
    context.mock.method(globalThis, "fetch", async () => {
      throw new TypeError("fetch failed");
    });
    assert.deepEqual([await requestCode("ada@example.com", "en"), await checkCode("ada@example.com", "123456")], ["failed", "failed"]);
  });

  it("asks for a new code on the third wrong try or after ten minutes, instead of another try that cannot work", () => {
    assert.equal(explainWrongCode({ wrongTries: 2, ageMs: 1000 }), "wrong");
    assert.equal(explainWrongCode({ wrongTries: 3, ageMs: 1000 }), "exhausted");
    assert.equal(explainWrongCode({ wrongTries: 1, ageMs: 601_000 }), "expired");
  });
});

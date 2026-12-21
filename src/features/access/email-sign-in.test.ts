import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AUTH_BASE_PATH } from "@/platform/auth/better-auth";

import { EMAIL_LINK_ENDPOINT, emailLinkError, mailboxOf, readEmail, readLinkToken, signInLinkUrl } from "./email-sign-in";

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

  it("calls a spent or unknown token expired and any other link problem failed", () => {
    assert.equal(emailLinkError("INVALID_TOKEN"), "expired");
    assert.equal(emailLinkError(["INVALID_TOKEN", "x"]), "expired");
    assert.equal(emailLinkError("failed_to_create_session"), "failed");
    assert.equal(emailLinkError(undefined), null);
  });

  it("sends the person to the confirm page, not straight to the token check, so a mail scanner cannot spend the link", () => {
    const url = new URL(signInLinkUrl("https://oms.example/", "Abc123Abc123Abc123", "en"));
    assert.equal(url.origin + url.pathname, "https://oms.example/login/link");
    assert.equal(url.searchParams.get("token"), "Abc123Abc123Abc123");
    assert.equal(new URL(signInLinkUrl("https://oms.example/", "Abc123Abc123Abc123", "pt-BR")).pathname, "/pt/login/link");
  });

  it("posts the form to the Better Auth magic link endpoint", () => {
    assert.equal(EMAIL_LINK_ENDPOINT, `${AUTH_BASE_PATH}/sign-in/magic-link`);
  });

  it("accepts only a plain token on the confirm page", () => {
    assert.equal(readLinkToken("Abc123Abc123Abc123"), "Abc123Abc123Abc123");
    assert.equal(readLinkToken("short"), null);
    assert.equal(readLinkToken("abc123abc123abc123&callbackURL=https://evil.example"), null);
    assert.equal(readLinkToken(undefined), null);
  });
});

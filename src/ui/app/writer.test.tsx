import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { NextIntlClientProvider, type Messages } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { useCanWrite, ViewOnlyNote, WriterOnly, WriterProvider } from "./writer";

const messages = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8")) as Messages;

const shownTo = (canWrite: boolean, children: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <WriterProvider canWrite={canWrite}>{children}</WriterProvider>
    </NextIntlClientProvider>,
  );

function Answer() {
  return useCanWrite() ? "can write" : "can only look";
}

describe("a person who can only look", () => {
  it("does not see a button that would be refused", () => {
    const button = (
      <WriterOnly>
        <button>Publish</button>
      </WriterOnly>
    );
    assert.match(shownTo(true, button), /Publish/);
    assert.equal(shownTo(false, button), "");
  });

  it("reads why a tool is missing and whom to ask", () => {
    const form = (
      <WriterOnly instead={<ViewOnlyNote />}>
        <button>Check</button>
      </WriterOnly>
    );
    const html = shownTo(false, form);
    assert.doesNotMatch(html, /Check/);
    assert.match(html, /You can look at everything here\. To change something, ask the owner/);
  });

  it("is known to every component below", () => {
    assert.equal(shownTo(true, <Answer />), "can write");
    assert.equal(shownTo(false, <Answer />), "can only look");
  });
});

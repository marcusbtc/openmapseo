import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, mock } from "node:test";

import { redirect } from "next/navigation";
import { renderToStaticMarkup } from "react-dom/server";

import { answerTexts } from "./answer-texts";
import { Answers } from "./answers";
import { Crash } from "./crash";
import { isOpening, onLostAnswer, onOpening, startOpening } from "./signals";
import { answered } from "./use-work";

const texts = answerTexts((key) => `text of ${key}`);

describe("an action whose answer never comes", () => {
  it("tells the person and keeps the screen", async () => {
    mock.method(console, "error", () => undefined);
    const told = mock.fn();
    const stop = onLostAnswer(told);
    const result = await answered(
      () => Promise.reject(new TypeError("Failed to fetch")),
      () => "as it was",
    );
    stop();
    mock.restoreAll();
    assert.equal(result, "as it was");
    assert.equal(told.mock.callCount(), 1);
  });

  it("lets a redirect through, so a finished action still moves on", async () => {
    const told = mock.fn();
    const stop = onLostAnswer(told);
    await assert.rejects(
      answered(
        async () => redirect("/app"),
        () => null,
      ),
      /NEXT_REDIRECT/,
    );
    stop();
    assert.equal(told.mock.callCount(), 0);
  });
});

describe("a page that takes long to open", () => {
  it("stays announced until the last click arrived", () => {
    const seen: boolean[] = [];
    const stop = onOpening(() => seen.push(isOpening()));
    const first = startOpening();
    const second = startOpening();
    first();
    second();
    stop();
    assert.deepEqual(seen, [true, true, true, false]);
  });
});

describe("a page that crashes", () => {
  it("says what happened, offers another try and a way out", () => {
    const html = renderToStaticMarkup(
      <Answers texts={texts}>
        <Crash error={new Error("x")} retry={() => undefined} home="/app" />
      </Answers>,
    );
    assert.match(html, /role="alert"><h1[^>]*>text of crashTitle/);
    assert.match(html, /<button type="button" class="oml-btn">text of retry<\/button><a class="oml-btn2" href="\/app">text of home<\/a>/);
  });

  it("is caught inside the app, outside it and in the root layout", () => {
    const app = path.resolve(import.meta.dirname, "../../app");
    assert.ok(readdirSync(path.join(app, "app")).includes("error.tsx"));
    assert.ok(readdirSync(app).includes("error.tsx"));
    assert.ok(readdirSync(app).includes("global-error.tsx"));
    assert.match(readFileSync(path.join(app, "layout.tsx"), "utf8"), /<Answers texts=/);
  });
});

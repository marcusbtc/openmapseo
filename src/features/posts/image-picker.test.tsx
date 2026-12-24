import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { AiImageSetup } from "./ai-image-panel";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { ImagePicker } = await import("./image-picker");

const texts = {
  label: "Image",
  none: "No image",
  upload: "Upload a photo",
  uploading: "Uploading",
  pick: "Pick from your Google profile photos",
  loading: "Loading photos",
  remove: "Remove image",
  ai: "Generate image with AI",
  pickerLabel: "Your Google profile photos",
  noPhotos: "No photos",
  choose: (n: number) => `Use photo ${n}`,
  alt: "Post image",
  error: (code: string) => code,
};

const render = (ai: AiImageSetup | null) =>
  renderToStaticMarkup(createElement(ImagePicker, { value: null, profileId: null, disabled: false, texts, ai, onChange: () => {} }));

describe("post image picker", () => {
  it("hides the AI image action when the server has no image key", () => {
    const html = render(null);
    assert.ok(html.includes("Upload a photo"));
    assert.ok(html.includes("Pick from your Google profile photos"));
    assert.ok(!html.includes("data-ai-image-open"));
  });

  it("shows the AI image action next to upload and Google photos when the key is set", () => {
    const html = render({ price: 19, logoUrl: null, references: [], library: [], subject: "A bakery", language: "en", startOpen: false });
    assert.match(html, /Upload a photo[\s\S]*Pick from your Google profile photos[\s\S]*data-ai-image-open=""[^>]*>Generate image with AI</);
  });
});

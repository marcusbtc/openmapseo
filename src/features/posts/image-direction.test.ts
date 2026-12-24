import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { imageDirection } from "./image-direction";
import { IMAGE_RECIPES } from "./images/image-recipes";

const brief = { category: "Bakery", references: 0, logo: false };

describe("direction of a post image", () => {
  it("keeps a photo to improve as it is and tells the model how to use the other photos", () => {
    const improve = imageDirection({ ...brief, recipe: "photo", references: 1 });
    const follow = imageDirection({ ...brief, recipe: "work", references: 2 });
    assert.match(improve, /same place/i);
    assert.notEqual(follow, imageDirection({ ...brief, recipe: "work" }));
    assert.ok(!improve.includes("new scene"));
  });

  it("leaves room for the logo with every kind of picture", () => {
    for (const recipe of IMAGE_RECIPES) assert.match(imageDirection({ ...brief, recipe, references: 1, logo: true }), /lower right corner/, recipe);
  });
});

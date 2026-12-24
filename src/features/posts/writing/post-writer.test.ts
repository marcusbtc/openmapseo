import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import type { Post } from "../model";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { previewBusiness } = await import("./post-writer");

const post = (extra: Partial<Post> = {}): Post => ({ id: "p1", tipo: "novidade", titulo: "Open late", texto: "Until 9 pm.", dia: "2027-03-10", cta: { tipo: "nenhum" }, fase: "rascunho", ...extra }) as Post;
const setup = {
  businessId: "b1",
  business: "Corner Bakery",
  profiles: [
    { id: "b1", name: "Corner Bakery" },
    { id: "b2", name: "Lakeside Dental" },
  ],
};

describe("the business shown in the post preview", () => {
  it("is the business of the post, not the main one", () => {
    assert.equal(previewBusiness(setup, post({ profileId: "b2" })), "Lakeside Dental");
  });

  it("is the business of the screen while there is no post or the post has no known business", () => {
    assert.equal(previewBusiness(setup, null), "Corner Bakery");
    assert.equal(previewBusiness(setup, post()), "Corner Bakery");
    assert.equal(previewBusiness(setup, post({ profileId: "gone" })), "Corner Bakery");
    assert.equal(previewBusiness({ ...setup, businessId: "b2", business: "Lakeside Dental" }, null), "Lakeside Dental");
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isGooglePhoto, isRealPhoto, uploadedPhotoPath } from "./image-recipes";

const ID = "0b9d6c1e-7a52-4c1f-9b3e-2f6a8d4c5e10";

describe("photos an image can follow", () => {
  it("offers uploads and Google photos, and leaves out images the AI made", () => {
    assert.ok(isRealPhoto(`https://app.example.test/api/uploads/posts/photo-${ID}.jpg`));
    assert.ok(isRealPhoto("https://lh3.googleusercontent.com/p/abc=s1600"));
    assert.ok(!isRealPhoto(`https://app.example.test/api/uploads/posts/ai-${ID}.jpg`));
  });

  it("reads only post photos of this install and photos on Google's host", () => {
    assert.equal(uploadedPhotoPath(`https://app.example.test/api/uploads/posts/ai-${ID}.jpg`), `/api/uploads/posts/ai-${ID}.jpg`);
    assert.equal(uploadedPhotoPath("/api/uploads/profile-brand/reference-1.png"), null);
    for (const url of ["http://lh3.googleusercontent.com/a", "https://lh3.googleusercontent.com:8443/a", "https://lh3.googleusercontent.com.evil.test/a", "https://evil.test/?lh3.googleusercontent.com", "nonsense"]) assert.equal(isGooglePhoto(url), false, url);
  });
});

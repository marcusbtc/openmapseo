import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { listProfilePhotos, readProfilePhotos } from "./media";

const body = {
  mediaItems: [
    { name: "accounts/1/locations/2/media/a", mediaFormat: "PHOTO", googleUrl: "https://lh3.googleusercontent.com/p/a=s1600", thumbnailUrl: "https://lh3.googleusercontent.com/p/a=s300", locationAssociation: { category: "EXTERIOR" }, createTime: "2026-10-01T10:00:00Z" },
    { name: "accounts/1/locations/2/media/b", mediaFormat: "VIDEO", googleUrl: "https://lh3.googleusercontent.com/p/b" },
    { name: "accounts/1/locations/2/media/c", mediaFormat: "PHOTO", googleUrl: "http://insecure.example/c.jpg" },
    { name: "accounts/1/locations/2/media/d", mediaFormat: "PHOTO", googleUrl: "https://lh3.googleusercontent.com/p/d", locationAssociation: { category: "LOGO" } },
  ],
};

describe("profile photos", () => {
  it("keeps https photos with their thumbnail and category, and drops videos and plain http", () => {
    assert.deepEqual(readProfilePhotos(body), [
      { name: "accounts/1/locations/2/media/a", url: "https://lh3.googleusercontent.com/p/a=s1600", thumbnailUrl: "https://lh3.googleusercontent.com/p/a=s300", category: "EXTERIOR" },
      { name: "accounts/1/locations/2/media/d", url: "https://lh3.googleusercontent.com/p/d", thumbnailUrl: "https://lh3.googleusercontent.com/p/d", category: "LOGO" },
    ]);
    assert.deepEqual(readProfilePhotos(null), []);
    assert.deepEqual(readProfilePhotos({ mediaItems: "nope" }), []);
  });

  it("asks Google for the media of the connected location with the token", async () => {
    const calls: Array<{ url: string; auth: string | null }> = [];
    const fake = async (url: string, init: RequestInit) => {
      calls.push({ url, auth: new Headers(init.headers).get("authorization") });
      return new Response(JSON.stringify(body), { status: 200 });
    };
    const photos = await listProfilePhotos({ token: "ya29.token", location: "accounts/1/locations/2", fetch: fake, base: "https://mybusiness.googleapis.com/v4" });
    assert.equal(photos.length, 2);
    assert.deepEqual(calls, [{ url: "https://mybusiness.googleapis.com/v4/accounts/1/locations/2/media?pageSize=100", auth: "Bearer ya29.token" }]);
  });

  it("refuses a location that is not an account location path", async () => {
    await assert.rejects(listProfilePhotos({ token: "t", location: "../../x", fetch: async () => new Response("{}"), base: "https://mybusiness.googleapis.com/v4" }));
  });
});

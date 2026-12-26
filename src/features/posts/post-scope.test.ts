import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createDraft, type PostSchedule, type Command, type Post } from "./model";
import { scheduleOfBusiness, EVERY_POST, mayChange, postVisible, visibleSchedule } from "./post-scope";

function post(id: string, profileId?: string, title = "Open on Sunday"): Post {
  const made = createDraft({ id, tipo: "novidade", titulo: title, texto: "We open on Sunday from 9am.", dia: "2026-12-28", cta: { tipo: "nenhum" }, ...(profileId ? { profileId } : {}) });
  if (!made.ok) throw new Error(made.error);
  return made.value;
}

const stored: PostSchedule = { posts: [post("p-main"), post("p-north", "north"), post("p-south", "south")], timeZone: "America/Asuncion" };

const south = { allowed: ["south"], main: "north" };
const north = { allowed: ["north"], main: "north" };
const idsOf = (schedule: PostSchedule) => schedule.posts.map((item) => item.id);

describe("posts of one business", () => {
  const homes = { main: "north", active: new Set(["north", "south"]) };

  it("keeps a post without a business, or of a removed one, with the main business", () => {
    const schedule: PostSchedule = { ...stored, posts: [...stored.posts, post("p-removed", "gone")] };
    assert.deepEqual(idsOf(scheduleOfBusiness(schedule, "north", homes)), ["p-main", "p-north", "p-removed"]);
    assert.deepEqual(idsOf(scheduleOfBusiness(schedule, "south", homes)), ["p-south"]);
  });

  it("shows every post while the account has no business", () => {
    assert.deepEqual(idsOf(scheduleOfBusiness(stored, null, { main: null, active: new Set() })), ["p-main", "p-north", "p-south"]);
  });
});

describe("posts a limited team member may see and change", () => {
  it("shows a limited member only the posts of their businesses", () => {
    assert.deepEqual(idsOf(visibleSchedule(stored, south)), ["p-south"]);
    assert.deepEqual(idsOf(visibleSchedule(stored, north)), ["p-main", "p-north"]);
    assert.equal(visibleSchedule(stored, EVERY_POST).posts.length, 3);
    assert.equal(postVisible(post("p-other", "north"), south), false);
  });

  it("lets a limited member change only the posts they can see", () => {
    const remove = (id: string): Command => ({ tipo: "apagar", id });
    assert.equal(mayChange(stored, remove("p-south"), south), true);
    assert.equal(mayChange(stored, remove("p-main"), south), false);
    assert.equal(mayChange(stored, remove("p-main"), north), true);
    assert.equal(mayChange(stored, remove("p-north"), south), false);
    assert.equal(mayChange(stored, remove("p-north"), { allowed: [], main: "north" }), false);
    assert.equal(mayChange(stored, remove("p-north"), EVERY_POST), true);
  });

  it("lets a limited member create a post only for their own businesses", () => {
    const create = (id: string, profileId?: string): Command => ({ tipo: "criar", id, postType: "novidade", titulo: "Open on Sunday", texto: "From 9am.", dia: "2026-12-28", cta: { tipo: "nenhum" }, ...(profileId ? { profileId } : {}) });
    assert.equal(mayChange(stored, create("p-new", "south"), south), true);
    assert.equal(mayChange(stored, create("p-new", "north"), south), false);
    assert.equal(mayChange(stored, create("p-new"), south), false);
    assert.equal(mayChange(stored, create("p-north", "south"), south), false);
    assert.equal(mayChange(stored, create("p-new", "north"), EVERY_POST), true);
  });
});

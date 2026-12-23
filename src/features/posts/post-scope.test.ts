import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createDraft, type Agenda, type Post } from "./model";
import { keepHiddenPosts, postVisible, visibleAgenda } from "./post-scope";

function post(id: string, profileId?: string, titulo = "Open on Sunday"): Post {
  const made = createDraft({ id, tipo: "novidade", titulo, texto: "We open on Sunday from 9am.", dia: "2026-12-28", cta: { tipo: "nenhum" }, ...(profileId ? { profileId } : {}) });
  if (!made.ok) throw new Error(made.erro);
  return made.valor;
}

const stored: Agenda = { posts: [post("p-main"), post("p-north", "north"), post("p-south", "south")], timeZone: "America/Asuncion" };

describe("posts a limited team member may see and change", () => {
  it("shows a limited member only the posts of their businesses and posts without one", () => {
    assert.deepEqual(visibleAgenda(stored, ["south"]).posts.map((item) => item.id), ["p-main", "p-south"]);
    assert.equal(visibleAgenda(stored, null).posts.length, 3);
    assert.equal(postVisible(post("p-other", "north"), ["south"]), false);
  });

  it("keeps the posts the member cannot see when the member saves the calendar", () => {
    const saved = keepHiddenPosts(stored, { posts: [post("p-south", "south", "New title")], timeZone: "America/Asuncion" }, ["south"]);
    assert.deepEqual(saved.posts.map((item) => item.id).sort(), ["p-north", "p-south"]);
    assert.equal(saved.posts.find((item) => item.id === "p-south")?.titulo, "New title");
  });

  it("ignores a change that moves or overwrites a post of another business", () => {
    const saved = keepHiddenPosts(stored, { posts: [post("p-north", "south", "Taken"), post("p-main", "north", "Moved")] }, ["south"]);
    assert.equal(saved.posts.find((item) => item.id === "p-north")?.titulo, "Open on Sunday");
    assert.equal(saved.posts.find((item) => item.id === "p-main")?.profileId, undefined);
    assert.equal(saved.posts.filter((item) => item.id === "p-north").length, 1);
  });

  it("saves the calendar as sent for a person who sees every business", () => {
    const incoming: Agenda = { posts: [post("p-new")] };
    assert.deepEqual(keepHiddenPosts(stored, incoming, null), incoming);
  });
});

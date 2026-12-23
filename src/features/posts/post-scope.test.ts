import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createDraft, type Agenda, type Command, type Post } from "./model";
import { mayChange, postVisible, visibleAgenda } from "./post-scope";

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

  it("lets a limited member change only the posts they can see", () => {
    const remove = (id: string): Command => ({ tipo: "apagar", id });
    assert.equal(mayChange(stored, remove("p-south"), ["south"]), true);
    assert.equal(mayChange(stored, remove("p-main"), ["south"]), true);
    assert.equal(mayChange(stored, remove("p-north"), ["south"]), false);
    assert.equal(mayChange(stored, remove("p-north"), []), false);
    assert.equal(mayChange(stored, remove("p-north"), null), true);
  });

  it("lets a limited member create a post only for their own businesses", () => {
    const create = (id: string, profileId?: string): Command => ({ tipo: "criar", id, postType: "novidade", titulo: "Open on Sunday", texto: "From 9am.", dia: "2026-12-28", cta: { tipo: "nenhum" }, ...(profileId ? { profileId } : {}) });
    assert.equal(mayChange(stored, create("p-new", "south"), ["south"]), true);
    assert.equal(mayChange(stored, create("p-new", "north"), ["south"]), false);
    assert.equal(mayChange(stored, create("p-north", "south"), ["south"]), false);
    assert.equal(mayChange(stored, create("p-new", "north"), null), true);
  });
});

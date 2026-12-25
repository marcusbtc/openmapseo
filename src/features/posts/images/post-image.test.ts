import assert from "node:assert/strict";
import { describe, it } from "node:test";

import en from "../../../../messages/en.json";

import { googleInputOf } from "../google-post/google-input";
import { scheduleOf, apply, approve, createDraft, reopen, type PostSchedule } from "../model";

const base = { id: "bread-01", tipo: "novidade", titulo: "Sourdough Saturday", texto: "Fresh sourdough at 7.", dia: "2027-03-10", cta: { tipo: "nenhum" } };
const photo = "https://lh3.googleusercontent.com/p/AF1Qip-photo=s1600";

describe("post image", () => {
  it("keeps an https image on a draft", () => {
    const made = createDraft({ ...base, imageUrl: photo });
    assert.ok(made.ok);
    assert.equal(made.value.imageUrl, photo);
  });

  it("refuses an image that is not https", () => {
    const made = createDraft({ ...base, imageUrl: "http://example.com/a.jpg" });
    assert.deepEqual(made, { ok: false, error: "image" });
    assert.ok(en.app.calendario.err.image);
  });

  it("sets, keeps and removes the image through edits", () => {
    const start: PostSchedule = { posts: [] };
    const created = apply(start, { tipo: "criar", id: "bread-01", postType: "novidade", titulo: base.titulo, texto: base.texto, dia: base.dia, cta: base.cta });
    assert.ok(created.ok);
    const withImage = apply(created.schedule, { tipo: "editar", id: "bread-01", imageUrl: photo });
    assert.ok(withImage.ok);
    assert.equal(withImage.schedule.posts[0].imageUrl, photo);
    const retitled = apply(withImage.schedule, { tipo: "editar", id: "bread-01", titulo: "New title" });
    assert.ok(retitled.ok);
    assert.equal(retitled.schedule.posts[0].imageUrl, photo);
    const moved = apply(retitled.schedule, { tipo: "mover", id: "bread-01", dia: "2027-03-11" });
    assert.ok(moved.ok);
    assert.equal(moved.schedule.posts[0].imageUrl, photo);
    const removed = apply(moved.schedule, { tipo: "editar", id: "bread-01", imageUrl: null });
    assert.ok(removed.ok);
    assert.equal(removed.schedule.posts[0].imageUrl, undefined);
  });

  it("survives approval, reopening and the stored file", () => {
    const made = createDraft({ ...base, imageUrl: photo });
    assert.ok(made.ok);
    const approved = approve(made.value, "2027-03-01T12:00:00.000Z");
    assert.equal(reopen(approved).imageUrl, photo);
    const stored = scheduleOf(JSON.parse(JSON.stringify({ telefone: "", posts: [approved] })));
    assert.equal(stored?.posts[0].imageUrl, photo);
  });

  it("sends the post image to Google unless another image is given", () => {
    const made = createDraft({ ...base, imageUrl: photo });
    assert.ok(made.ok);
    assert.equal(googleInputOf(made.value).imagem, photo);
    assert.equal(googleInputOf(made.value, "https://example.com/other.jpg").imagem, "https://example.com/other.jpg");
    const plain = createDraft(base);
    assert.ok(plain.ok);
    assert.equal(googleInputOf(plain.value).imagem, undefined);
  });
});

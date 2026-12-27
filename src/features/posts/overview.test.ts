import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createDraft, type Post } from "./model";
import { postsOverview } from "./overview";
import type { PostStatus } from "./schedule-rules";

const today = "2026-12-24";

function world(entries: Array<[string, PostStatus]>, connected = true) {
  const status = new Map<string, PostStatus>();
  const posts = entries.map(([day, state], index): Post => {
    const made = createDraft({ id: `post-${index}`, tipo: "novidade", titulo: `Post ${index}`, texto: "Fresh at 7.", dia: day, cta: { tipo: "nenhum" } });
    assert.ok(made.ok);
    status.set(made.value.id, state);
    return made.value;
  });
  return postsOverview({ posts, statusFor: (post) => status.get(post.id) ?? "draft", today, connected });
}

describe("posts overview", () => {
  it("lays out four weeks from the Sunday of this week", () => {
    const { weeks } = world([]);
    assert.deepEqual(weeks.map((week) => [week.start, week.end]), [["2026-12-20", "2026-12-26"], ["2026-12-27", "2027-01-02"], ["2027-01-03", "2027-01-09"], ["2027-01-10", "2027-01-16"]]);
  });

  it("counts a week only when a post went out or is scheduled", () => {
    const view = world([["2026-12-22", "published"], ["2026-12-29", "draft"], ["2027-01-05", "scheduled"], ["2027-01-20", "scheduled"]]);
    assert.equal(view.covered, 2);
    assert.deepEqual(view.weeks.map((week) => week.covered), [true, false, true, false]);
    assert.deepEqual(view.gaps.map((week) => week.start), ["2027-01-10"]);
  });

  it("keeps the stopped posts apart from the ones ready to review, the next one first", () => {
    const view = world([["2026-12-10", "draft"], ["2026-12-31", "draft"], ["2026-12-28", "approved"], ["2026-12-23", "failed"], ["2026-12-01", "approved"]]);
    assert.deepEqual(view.stuck.map((post) => post.dia), ["2026-12-23"]);
    assert.deepEqual(view.ready.map((post) => post.dia), ["2026-12-28", "2026-12-31"]);
  });

  it("counts the weeks in a row with a published post, and keeps the row while this week is still open", () => {
    assert.equal(world([["2026-12-22", "published"], ["2026-12-15", "published"], ["2026-12-08", "published"], ["2026-11-24", "published"]]).streak, 3);
    assert.equal(world([["2026-12-15", "published"], ["2026-12-08", "published"]]).streak, 2);
    assert.equal(world([["2026-12-08", "published"]]).streak, 0);
    assert.equal(world([["2026-12-22", "published"], ["2026-12-15", "published"]]).lastOut?.dia, "2026-12-22");
  });

  it("offers one next step, the most urgent first", () => {
    const full: Array<[string, PostStatus]> = [["2026-12-26", "scheduled"], ["2026-12-29", "scheduled"], ["2027-01-05", "scheduled"], ["2027-01-12", "scheduled"]];
    assert.equal(world([]).step, "first");
    assert.equal(world([], false).step, "first");
    assert.equal(world([["2026-12-26", "failed"], ["2026-12-29", "draft"]]).step, "fix");
    assert.equal(world([["2026-12-26", "failed"]], false).step, "connect");
    assert.equal(world([["2026-12-29", "draft"]], false).step, "connect");
    assert.equal(world([["2026-12-29", "draft"]]).step, "review");
    assert.equal(world([["2026-12-26", "scheduled"], ["2026-12-01", "draft"]]).step, "fill");
    assert.equal(world(full).step, "write");
  });
});

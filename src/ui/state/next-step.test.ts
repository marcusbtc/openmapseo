import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

describe("the green button takes a person to the end of the task", () => {
  it("schedules a post when the business can publish, and approves only when it cannot", () => {
    assert.match(read("features/posts/post-form.tsx"), /canScheduleHere \? "oml-btn2" : "oml-btn"\}.*tipo: "aprovar"/);
    assert.match(read("features/posts/scheduling/schedule-panel.tsx"), /className="oml-btn"[^>]*onClick=\{\(\) => onSchedule\(/);
  });

  it("goes on to the map after the businesses are chosen", () => {
    assert.match(read("features/businesses/picker.tsx"), /settled \? \(\s*<Link className="oml-btn" href="\/app"/);
  });

  it("says that a reply was published and a draft was saved", () => {
    assert.match(read("features/reviews/profile-review-item.tsx"), /action=\{publishGoogleAction\} said=\{t\("published"\)\}/);
    assert.match(read("features/posts/calendar/use-post-calendar.ts"), /say\(t\("draftSaved"\)\)/);
  });
});

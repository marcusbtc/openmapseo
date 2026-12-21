import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { LOCALES } from "@/platform/i18n/locale";

import { SAMPLE_CALENDAR_DAYS, SAMPLE_POSTS, sampleCalendar } from "./sample-week";

test("the sample calendar starts on a Monday and holds four full weeks", () => {
  const calendar = sampleCalendar("en");
  assert.equal(calendar.weekdays[0], "Mon");
  assert.equal(calendar.days.length, SAMPLE_CALENDAR_DAYS);
  assert.equal(calendar.days.filter((day) => day.post).length, SAMPLE_POSTS.length);
});

test("each sample post sits on the weekday its label names", () => {
  for (const locale of LOCALES) {
    const { posts } = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8")).site.figures;
    const calendar = sampleCalendar(locale);
    for (const post of SAMPLE_POSTS) {
      const position = calendar.days.findIndex((day) => day.post === post);
      const label = `${calendar.weekdays[position % 7]} ${post.date}`;
      assert.equal(label.toLowerCase(), posts[post.day].toLowerCase());
    }
  }
});

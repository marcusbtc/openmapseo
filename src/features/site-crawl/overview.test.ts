import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ISSUE_CODES, type Issue } from "./checks";
import { countTones, groupIssues, pageTones } from "./overview";

const HOME = "https://bella.example/";
const CAKES = "https://bella.example/cakes";
const TEAM = "https://bella.example/team";

const issue = (code: Issue["code"], severity: Issue["severity"], url: string | null = HOME): Issue => ({ code, severity, url, detail: null });

describe("site crawl: the short list of the screen", () => {
  it("groups the same problem and puts the worst and the most common first", () => {
    const groups = groupIssues([issue("images_without_alt", "low"), issue("missing_h1", "medium"), issue("missing_description", "medium"), issue("missing_description", "medium", CAKES), issue("broken_page", "high", TEAM)], []);
    assert.deepEqual(groups.map((group) => [group.code, group.issues.length]), [["broken_page", 1], ["missing_description", 2], ["missing_h1", 1], ["images_without_alt", 1]]);
  });

  it("leaves out only what the list of fixes already says", () => {
    const issues = [issue("nap_phone_missing", "high", null), issue("schema_phone_mismatch", "high"), issue("slow_home", "low")];
    assert.deepEqual(groupIssues(issues, ["nap"]).map((group) => group.code), ["schema_phone_mismatch", "slow_home"]);
    assert.equal(groupIssues(issues, []).length, 3);
  });

  it("colors each page once by its worst problem, worst first", () => {
    const pages = pageTones([HOME, CAKES, TEAM, CAKES], [issue("images_without_alt", "low", CAKES), issue("missing_title", "high", CAKES), issue("no_click_to_call", "medium", null), issue("missing_h1", "medium", TEAM)]);
    assert.deepEqual(pages, [{ url: CAKES, tone: "high" }, { url: TEAM, tone: "medium" }, { url: HOME, tone: "clear" }]);
    assert.deepEqual(countTones(pages), { high: 1, medium: 1, low: 0, clear: 1 });
  });

  it("says how to fix every problem in every language", async () => {
    for (const locale of ["en", "pt-BR", "es"]) {
      const { default: messages } = await import(`../../../messages/${locale}.json`, { with: { type: "json" } });
      const { how, issue: names } = messages.app.siteCrawl as Record<"how" | "issue", Record<string, string>>;
      for (const code of ISSUE_CODES) assert.ok(how[code] && names[code], `${locale} ${code}`);
    }
  });
});

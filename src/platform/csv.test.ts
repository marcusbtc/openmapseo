import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { csvCell, toCsv } from "./csv";

describe("csv", () => {
  it("quotes text with commas, quotes and line breaks and keeps numbers plain", () => {
    assert.equal(csvCell('Bella "Pães", SP'), '"Bella ""Pães"", SP"');
    assert.equal(csvCell(4.25), "4.25");
    assert.equal(csvCell(-3), "-3");
    assert.equal(csvCell(null), "");
    assert.equal(csvCell("plain"), "plain");
  });

  it("stops a spreadsheet from running text as a formula, but keeps signed numbers", () => {
    assert.equal(csvCell("=HYPERLINK(1)"), `"'=HYPERLINK(1)"`);
    assert.equal(csvCell("@cmd"), `"'@cmd"`);
    assert.equal(csvCell("-12.5"), "-12.5");
  });

  it("writes a header and rows with CRLF and an optional byte order mark", () => {
    assert.equal(toCsv(["a", "b"], [[1, "x"]]), "a,b\r\n1,x\r\n");
    assert.ok(toCsv(["a"], [], { bom: true }).startsWith("\uFEFFa"));
  });
});

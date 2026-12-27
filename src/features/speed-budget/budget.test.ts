import assert from "node:assert/strict";
import { it } from "node:test";

import { HTML_KB, overBudget, SERVER_MS } from "./budget";

it("names each limit that a screen breaks, and stays silent inside them", () => {
  const screen = "/app";
  const kb = HTML_KB[screen]!;
  assert.deepEqual(overBudget({ screen, status: 200, kb, ms: SERVER_MS }), []);
  assert.deepEqual(overBudget({ screen, status: 500, kb: kb + 10, ms: SERVER_MS + 50 }), [
    "/app answered 500",
    `/app sends ${kb + 10} KB of HTML, over its ${kb} KB`,
    `/app takes ${SERVER_MS + 50} ms on the server, over the ${SERVER_MS} ms of every screen`,
  ]);
});

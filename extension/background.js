import { startAnalysis } from "./lib/api.mjs";
import { SERVER } from "./lib/config.mjs";

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message?.kind !== "analyze" || typeof message.place !== "string") return false;
  const depth = message.depth === "full" ? "full" : "quick";
  startAnalysis(SERVER, { place: message.place, depth })
    .then((url) => chrome.tabs.create({ url }))
    .then(() => reply({ ok: true }), () => reply({ ok: false }));
  return true;
});

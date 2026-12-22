import { SERVER } from "./lib/config.mjs";

for (const node of document.querySelectorAll("[data-i18n]")) {
  const text = chrome.i18n.getMessage(node.getAttribute("data-i18n") ?? "");
  if (text) node.textContent = text;
}
document.documentElement.lang = chrome.i18n.getUILanguage();
document.querySelector("#open")?.setAttribute("href", `${SERVER.origin}/app`);

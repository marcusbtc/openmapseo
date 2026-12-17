import { hasResultFeed, stamp, readPage } from "./page.mjs";
import { requestFromReading } from "./request.mjs";

export function readAndStamp(doc) {
  const request = requestFromReading(readPage(doc));
  if (request.kind === "list" || (request.kind === "profile" && hasResultFeed(doc))) stamp(doc, request.cards);
  return request;
}

const IDENTITY = ["kind", "cid", "placeId", "latitude", "longitude"];

export function samePlace(a, b) {
  if (!a || !b) return false;
  return IDENTITY.every((key) => (a[key] ?? null) === (b[key] ?? null));
}

export function watch({ window, doc, onChange, wait = 300, interval = 800 }) {
  let lastUrl = doc.location?.href ?? "";
  let pending = null;
  let reason = "dom";

  const schedule = (trigger) => {
    if (trigger === "url") reason = "url";
    if (pending !== null) window.clearTimeout(pending);
    pending = window.setTimeout(() => {
      pending = null;
      const now = reason;
      reason = "dom";
      onChange(now);
    }, wait);
  };

  const checkUrl = () => {
    const href = doc.location?.href ?? "";
    if (href === lastUrl) return;
    lastUrl = href;
    schedule("url");
  };

  const own = (no) =>
    no instanceof window.HTMLElement && (no.classList.contains("og-rank") || no.id === "openmapseo-panel");
  const observer = new window.MutationObserver((changes) => {
    const fromOutside = changes.some((m) => [...Array.from(m.addedNodes), ...Array.from(m.removedNodes)].some((no) => !own(no)));
    if (fromOutside) schedule("dom");
    checkUrl();
  });
  observer.observe(doc.body ?? doc.documentElement, { childList: true, subtree: true });
  const clock = window.setInterval(checkUrl, interval);
  window.addEventListener("popstate", checkUrl);
  window.addEventListener("hashchange", checkUrl);

  return () => {
    observer.disconnect();
    window.clearInterval(clock);
    window.removeEventListener("popstate", checkUrl);
    window.removeEventListener("hashchange", checkUrl);
    if (pending !== null) window.clearTimeout(pending);
  };
}

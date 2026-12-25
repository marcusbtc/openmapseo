export function pairing({ wait = 1500, now = Date.now } = {}) {
  const confirmedNames = new Map();
  let current = "";
  let since = 0;

  return ({ place, name, confirmed }) => {
    if (confirmed) {
      confirmedNames.set(place, name);
      return "match";
    }
    if (confirmedNames.has(place)) return "stale";
    const pair = JSON.stringify([place, name]);
    if (pair !== current) {
      current = pair;
      since = now();
    }
    return now() - since >= wait ? "match" : "settling";
  };
}

export function watch({ window, doc, own, onChange, wait = 300, interval = 800 }) {
  let lastUrl = doc.location?.href ?? "";
  let pending = null;

  const schedule = () => {
    if (pending !== null) return;
    pending = window.setTimeout(() => {
      pending = null;
      onChange();
    }, wait);
  };

  const checkUrl = () => {
    const href = doc.location?.href ?? "";
    if (href === lastUrl) return;
    lastUrl = href;
    schedule();
  };

  const observer = new window.MutationObserver((changes) => {
    if (changes.some((change) => [...change.addedNodes].some((node) => node !== own) || change.removedNodes.length > 0)) schedule();
    checkUrl();
  });
  observer.observe(doc.documentElement, { childList: true, subtree: true });
  const clock = window.setInterval(checkUrl, interval);
  window.addEventListener("popstate", checkUrl);

  return () => {
    observer.disconnect();
    window.clearInterval(clock);
    window.removeEventListener("popstate", checkUrl);
    if (pending !== null) window.clearTimeout(pending);
  };
}

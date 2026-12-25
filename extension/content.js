(async () => {
  const base = chrome.runtime.getURL("");
  const [{ HOST_ID, readBusiness }, { draw, placeHost }, { pairing, watch }, { SERVER }] = await Promise.all(["business", "panel", "live", "config"].map((name) => import(`${base}lib/${name}.mjs`)));

  const SETTLE = 1500;
  const text = (key, value) => chrome.i18n.getMessage(key, value === undefined ? undefined : String(value));
  const texts = { name: text("ext_name"), quick: text("panel_quick"), full: text("panel_full"), opening: text("panel_opening"), credits: (count) => text("panel_credits", count) };
  const host = document.createElement("div");
  host.id = HOST_ID;
  const stateOf = pairing({ wait: SETTLE });
  let shown = null;
  let busy = null;
  let recheck = null;

  const paint = () => draw(host, { texts, server: SERVER, busy, stylesheet: `${base}panel.css`, onAnalyze: analyze });

  async function analyze(depth) {
    const clicked = shown;
    refresh();
    if (busy || !clicked || shown !== clicked) return;
    busy = depth;
    paint();
    try {
      await chrome.runtime.sendMessage({ kind: "analyze", place: clicked, depth });
    } finally {
      busy = null;
      paint();
    }
  }

  function refresh() {
    window.clearTimeout(recheck);
    const business = readBusiness(document);
    const state = business ? stateOf(business) : "none";
    if (state === "settling") recheck = window.setTimeout(refresh, SETTLE);
    if (state !== "match") {
      host.remove();
      shown = null;
      return;
    }
    shown = business.place;
    placeHost(host, business);
  }

  paint();
  refresh();
  watch({ window, doc: document, own: host, onChange: refresh });
})();

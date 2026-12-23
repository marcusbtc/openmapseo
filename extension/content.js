(async () => {
  const base = chrome.runtime.getURL("");
  const [{ readBusiness }, { draw, placeHost }, { watch }, { SERVER }] = await Promise.all(["business", "panel", "live", "config"].map((name) => import(`${base}lib/${name}.mjs`)));

  const text = (key, value) => chrome.i18n.getMessage(key, value === undefined ? undefined : String(value));
  const texts = { name: text("ext_name"), quick: text("panel_quick"), full: text("panel_full"), opening: text("panel_opening"), credits: (count) => text("panel_credits", count) };
  const host = document.createElement("div");
  host.id = "openmapseo-panel";
  let shown = null;
  let busy = null;

  const paint = (business) => draw(host, { business, texts, server: SERVER, busy, stylesheet: `${base}panel.css`, onAnalyze: (depth) => analyze(business, depth) });

  async function analyze(business, depth) {
    if (busy) return;
    busy = depth;
    paint(business);
    try {
      await chrome.runtime.sendMessage({ kind: "analyze", place: business.place, depth });
    } finally {
      busy = null;
      if (shown) paint(shown);
    }
  }

  function refresh() {
    const business = readBusiness(document);
    if (!business) {
      host.remove();
      shown = null;
      return;
    }
    placeHost(document, host, business);
    if (shown?.place === business.place && shown.name === business.name) return;
    shown = business;
    paint(business);
  }

  refresh();
  watch({ window, doc: document, own: host, onChange: refresh });
})();

(async () => {
  const base = chrome.runtime.getURL("");
  const [page, requestModule, panelModule, dom, photosModule, copyModule, questionsModule, textsModule, cardsModule, live, shortcutsModule] = await Promise.all([
    import(base + "lib/page.mjs"),
    import(base + "lib/request.mjs"),
    import(base + "lib/panel.mjs"),
    import(base + "lib/dom.mjs"),
    import(base + "lib/photos.mjs"),
    import(base + "lib/copy.mjs"),
    import(base + "lib/questions.mjs"),
    import(base + "lib/popup-model.mjs"),
    import(base + "lib/cards.mjs"),
    import(base + "lib/live.mjs"),
    import(base + "lib/shortcuts.mjs"),
  ]);

  let request = live.readAndStamp(document);
  if (!request.kind) return;

  const photos = await chrome.runtime.sendMessage({ kind: "photos" });
  const paired = await chrome.runtime.sendMessage({ kind: "origin" });
  const appOrigin = paired?.ok && typeof paired.origin === "string" ? paired.origin : null;
  let state = panelModule.reduce(panelModule.INITIAL_STATE, { kind: "enable-photos", enabled: photos?.enabled === true });
  const host = document.createElement("div");
  host.id = "openmapseo-panel";
  document.documentElement.append(host);
  const texts = catalogEntries(textsModule.EN_TEXTS);

  const paint = () => {
    const complete = { ...requestWithLinks(request, cardsModule), shortcuts: shortcutsModule.shortcuts(request, appOrigin, texts, state.profile?.category ?? null) };
    dom.draw(host, panelModule.panelModel(state, texts, complete), {
      stylesheet: chrome.runtime.getURL("panel.css"),
      onClick: (button) => onClick(button),
    });
  };

  async function onClick(button) {
    if (!panelModule.clickAllowed(button)) return;
    if (button.action === "copy" || button.action === "copy-link") {
      copyModule.copyText(document, typeof button.text === "string" ? button.text : "");
      return;
    }
    if (button.action === "photos") {
      const dates = photosModule.readDates({ enabled: true, texts: page.datesOnScreen(document) });
      state = panelModule.reduce(state, { kind: "photos", photos: dates });
      paint();
      return;
    }
    if (button.action === "questions") {
      state = panelModule.reduce(state, { kind: "questions", questions: questionsModule.prepareQuestions(request.questions) });
      paint();
      return;
    }
    if (button.action === "read-profile") {
      const profile = await chrome.runtime.sendMessage({ kind: "profile", request: requestModule.profileBody(request) });
      if (profile?.ok) {
        state = panelModule.reduce(state, { kind: "profile", profile: profile });
        request = requestModule.requestWithProfile(request, profile);
      } else {
        state = panelModule.reduce(state, { kind: "notice", code: profile?.code ?? "response" });
      }
      paint();
      return;
    }
    if (button.action === "analyze-quick" || button.action === "analyze-full") {
      const analysis = await chrome.runtime.sendMessage({
        kind: "pre-analysis",
        placeId: request.placeId,
        depth: button.action === "analyze-full" ? "full" : "quick",
      });
      if (analysis?.ok) {
        state = panelModule.reduce(state, {
          kind: "analysis",
          analysis: panelModule.analysisOf(analysis, texts, appUrl(analysis.openUrl)),
        });
      } else {
        state = panelModule.reduce(state, { kind: "notice", code: analysis?.code ?? "response" });
      }
      paint();
    }
  }

  paint();
  live.watch({
    window: window,
    doc: document,
    onChange: () => {
      const newItem = live.readAndStamp(document);
      if (!newItem.kind) return;
      if (!live.samePlace(request, newItem)) {
        state = panelModule.reduce(panelModule.INITIAL_STATE, { kind: "enable-photos", enabled: state.photosOn });
        request = newItem;
      } else {
        request = { ...newItem, placeId: request.placeId ?? newItem.placeId };
      }
      paint();
    },
  });
})();

function catalogEntries(base) {
  const output = { ...base };
  for (const key of Object.keys(base)) {
    let text = "";
    try {
      text = chrome.i18n.getMessage(key);
    } catch {
      text = "";
    }
    output[key] = { message: text || base[key].message };
  }
  return output;
}

function requestWithLinks(request, cards) {
  return {
    ...request,
    cards: request.cards.map((card) => ({
      ...card,
      href: card.category ? cards.categoryUrl(card.category) : null,
    })),
  };
}

function appUrl(path) {
  if (typeof path !== "string") return null;
  if (path.startsWith("/")) return path;
  try {
    const url = new URL(path);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.hostname === "google.com" || url.hostname.endsWith(".google.com") || url.hostname.includes("googleapis")) return null;
    return url.href;
  } catch {
    return null;
  }
}

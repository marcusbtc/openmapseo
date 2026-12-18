import { listCategories, searchLink } from "./shortcuts.mjs";
import { FULL_PRICE, QUICK_PRICE } from "./prices.mjs";
import { CAP_DEFAULT, CAP_MAX, clampCap } from "./maps-list.mjs";

export const ACTIONS = new Set([
  "read-profile",
  "analyze-quick",
  "analyze-full",
  "copy",
  "copy-link",
  "open-app",
  "photos",
  "questions",
  "category",
  "shortcut",
  "view-research",
  "export",
  "export-stop",
  "download-csv",
  "send-leads",
  "open-leads",
]);

export const EXPORT_IDLE = { phase: "idle", cap: CAP_DEFAULT, count: 0, items: [], csvUrl: null, fileName: null, url: null, saved: 0 };

export const INITIAL_STATE = {
  screen: "profile",
  photosOn: false,
  profile: null,
  analysis: null,
  questions: [],
  photos: null,
  notice: null,
  exportList: EXPORT_IDLE,
};

const UNPAIRED_CODES = new Set(["signedOut", "revoked", "expired", "signature", "malformed"]);

export function clickAllowed(button) {
  return Boolean(button) && button.owner === "openmapseo" && typeof button.action === "string" && ACTIONS.has(button.action);
}

export function reduce(state, action) {
  if (!action || typeof action !== "object") return state;
  if (action.kind === "publish" || action.kind === "open-photo" || action.kind === "scroll") return state;
  if (action.kind === "notice") {
    const list = state.exportList ?? EXPORT_IDLE;
    return { ...state, notice: UNPAIRED_CODES.has(action.code) ? "signedOut" : action.code ? "failed" : null, exportList: list.phase === "sending" ? { ...list, phase: "ready" } : list };
  }
  if (action.kind === "enable-photos") return { ...state, photosOn: action.enabled === true };
  if (action.kind === "profile") return { ...state, screen: "profile", profile: action.profile ?? null, notice: null };
  if (action.kind === "analysis") return { ...state, screen: "analysis", analysis: action.analysis ?? null, notice: null };
  if (action.kind === "questions") return { ...state, screen: "questions", questions: Array.isArray(action.questions) ? action.questions : [] };
  if (typeof action.kind === "string" && action.kind.startsWith("export-")) {
    return { ...state, exportList: reduceExport(state.exportList ?? EXPORT_IDLE, action), notice: action.kind === "export-sent" ? null : state.notice };
  }
  if (action.kind === "photos") {
    if (!state.photosOn) return { ...state, screen: "photos", photos: { enabled: false, photosByMonth: {}, lastYear: 0 } };
    return { ...state, screen: "photos", photos: action.photos ?? null };
  }
  return state;
}

function reduceExport(current, action) {
  if (action.kind === "export-cap") return { ...current, cap: clampCap(action.cap) };
  if (action.kind === "export-start") return { ...EXPORT_IDLE, cap: current.cap, phase: "loading" };
  if (action.kind === "export-progress") return { ...current, count: Number.isInteger(action.count) ? action.count : current.count };
  if (action.kind === "export-ready") {
    const items = Array.isArray(action.items) ? action.items : [];
    return { ...current, phase: "ready", items, count: items.length, csvUrl: items.length > 0 && typeof action.csvUrl === "string" ? action.csvUrl : null, fileName: typeof action.fileName === "string" ? action.fileName : null, url: null, saved: 0 };
  }
  if (action.kind === "export-sending") return current.items.length > 0 ? { ...current, phase: "sending" } : current;
  if (action.kind === "export-sent") return { ...current, phase: "sent", url: typeof action.url === "string" ? action.url : null, saved: Number.isInteger(action.saved) ? action.saved : current.items.length };
  if (action.kind === "export-failed") return { ...current, phase: current.items.length > 0 ? "ready" : "idle" };
  if (action.kind === "export-reset") return { ...EXPORT_IDLE, cap: CAP_DEFAULT };
  return current;
}

function exportPart(list, request, msg, top) {
  const rows = top.rows;
  const fields = top.fields;
  const button = (item) => {
    if (clickAllowed(item)) top.buttons.push(item);
  };
  const busy = list.phase === "loading" || list.phase === "sending";
  if (list.phase === "loading") {
    rows.push({ label: msg("panel_export_loading"), value: `${list.count} / ${list.cap}` });
    button({ owner: "openmapseo", action: "export-stop", label: msg("panel_export_stop") });
    return;
  }
  if (!busy) {
    fields.push({ id: "cap", label: msg("panel_export_cap"), value: list.cap, min: 1, max: CAP_MAX });
    button({ owner: "openmapseo", action: "export", label: msg("panel_export"), primary: list.phase === "idle" });
  }
  if (list.phase === "idle") return;
  if (list.items.length === 0) {
    rows.push({ label: msg("panel_export_none"), value: "" });
    return;
  }
  rows.push({ label: msg("panel_export_ready"), value: String(list.items.length) });
  if (list.csvUrl) button({ owner: "openmapseo", action: "download-csv", label: msg("panel_export_download"), href: list.csvUrl, download: list.fileName ?? "maps-list.csv" });
  if (list.phase === "sending") rows.push({ label: msg("panel_export_sending"), value: "" });
  if (list.phase === "sent") {
    rows.push({ label: msg("panel_export_sent"), value: String(list.saved) });
    if (list.url) button({ owner: "openmapseo", action: "open-leads", label: msg("panel_export_open"), href: list.url });
    return;
  }
  if (list.phase !== "ready") return;
  if (request.paired) button({ owner: "openmapseo", action: "send-leads", label: msg("panel_export_send"), primary: true });
  else rows.push({ label: msg("panel_export_pair"), value: "" });
}

export function reviewLink(placeId) {
  return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;
}

export function analysisOf(response, texts, openUrl) {
  if (response?.sample === false) {
    const price = Number.isInteger(response.price) && response.price >= 0 ? response.price : null;
    return {
      name: texts.panel_pre_title.message,
      rating: null,
      notice: texts.panel_pre_notice.message,
      charge: price === null ? null : `${price} ${texts.panel_credits.message}`,
      openUrl: openUrl,
    };
  }
  const view = response?.view;
  return { name: view?.name, rating: view?.rating, notice: view?.notice, charge: view?.charge, openUrl: openUrl };
}

export function panelModel(state, texts, request) {
  const msg = (key) => texts[key].message;
  const rows = [];
  const buttons = [];
  const top = { rows: [], fields: [], buttons: [] };
  const button = (item) => {
    if (clickAllowed(item)) buttons.push(item);
  };

  if (!request?.kind) rows.push({ label: msg("panel_no_profile"), value: "" });
  if (request?.cid) rows.push({ label: msg("panel_cid"), value: String(request.cid) });
  if (request?.placeId) rows.push({ label: msg("panel_place"), value: String(request.placeId) });
  if (request?.featureId) rows.push({ label: msg("panel_feature"), value: String(request.featureId) });
  if (typeof request?.latitude === "number" && typeof request?.longitude === "number") {
    rows.push({ label: msg("panel_gps"), value: `${request.latitude}, ${request.longitude}` });
  }
  if (state.notice === "signedOut") rows.push({ label: msg("panel_unpaired"), value: "" });
  if (state.notice === "failed") rows.push({ label: msg("panel_failed"), value: "" });
  if (request?.invite) rows.push({ label: msg("panel_invite"), value: "" });

  const profile = state.profile;
  if (profile?.name) rows.push({ label: msg("popup_account"), value: String(profile.name) });
  if (profile?.category) rows.push({ label: msg("panel_categories"), value: String(profile.category) });
  if (profile) {
    if (profile.claimed === true) rows.push({ label: msg("panel_claimed"), value: "" });
    else if (profile.claimed === false) rows.push({ label: msg("panel_unclaimed"), value: "" });
    else rows.push({ label: msg("panel_claim_unknown"), value: "" });
  }

  if (request?.kind === "list") exportPart(state.exportList ?? EXPORT_IDLE, request, msg, top);

  if (request?.kind === "list") {
    const total = (request.cards ?? []).length;
    if (total > 0) rows.push({ label: msg("panel_numbered"), value: String(total) });
    else rows.push({ label: msg("panel_waiting"), value: "" });
    const links = new Map((request.cards ?? []).map((c) => [c.category, c.href ?? null]));
    for (const chip of listCategories(request.cards ?? [])) {
      button({ owner: "openmapseo", action: "category", label: `${chip.category} ×${chip.times}`, href: links.get(chip.category) ?? null });
    }
    for (const card of request.cards ?? []) {
      const extra = card.category ? ` · ${card.category}` : "";
      rows.push({ label: msg("panel_number"), value: `${card.rank}. ${card.title}${extra}` });
    }
  }

  if (state.screen === "analysis" && state.analysis) {
    rows.push({ label: String(state.analysis.name ?? ""), value: String(state.analysis.rating ?? "") });
    if (state.analysis.notice) rows.push({ label: String(state.analysis.notice), value: "" });
    if (state.analysis.charge) rows.push({ label: String(state.analysis.charge), value: "" });
  }

  if (state.screen === "questions") {
    rows.push({ label: msg("panel_draft_note"), value: "" });
    if (state.questions.length === 0) rows.push({ label: msg("panel_no_questions"), value: "" });
    for (const item of state.questions) {
      rows.push({ label: item.question, value: item.draft });
      button({ owner: "openmapseo", action: "copy", id: item.id, label: msg("panel_copy"), text: item.draft });
    }
  }

  if (state.photosOn) {
    button({ owner: "openmapseo", action: "photos", label: msg("panel_photos_on") });
    if (state.photos) rows.push({ label: msg("panel_photos_count"), value: String(state.photos.lastYear ?? 0) });
  } else {
    rows.push({ label: msg("panel_photos_off"), value: "" });
  }

  if (request?.cid || request?.placeId || typeof request?.latitude === "number") {
    button({ owner: "openmapseo", action: "read-profile", label: msg("panel_read") });
  }
  if (request?.placeId) {
    button({ owner: "openmapseo", action: "analyze-quick", label: msg("panel_quick"), price: QUICK_PRICE });
    button({ owner: "openmapseo", action: "analyze-full", label: msg("panel_full"), price: FULL_PRICE });
    button({ owner: "openmapseo", action: "copy-link", label: msg("panel_copy_link"), text: reviewLink(request.placeId) });
    if (state.analysis?.openUrl) button({ owner: "openmapseo", action: "open-app", label: msg("panel_open"), href: state.analysis.openUrl });
  }
  const searchQuery = searchLink(request?.cid);
  if (searchQuery) button({ owner: "openmapseo", action: "view-research", label: msg("panel_search_view"), href: searchQuery });
  for (const shortcut of request?.shortcuts ?? []) button(shortcut);
  if (request?.kind === "owner") button({ owner: "openmapseo", action: "questions", label: msg("panel_questions") });

  rows.push({ label: msg("panel_processed"), value: "" });
  rows.push({ label: msg("panel_sent"), value: "" });

  return { title: msg("panel_title"), top: top, rows: rows, buttons: buttons };
}

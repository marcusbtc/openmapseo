import { listCategories, searchLink } from "./shortcuts.mjs";
import { FULL_PRICE, QUICK_PRICE } from "./prices.mjs";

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
]);

export const INITIAL_STATE = {
  screen: "profile",
  photosOn: false,
  profile: null,
  analysis: null,
  questions: [],
  photos: null,
  notice: null,
};

const UNPAIRED_CODES = new Set(["signedOut", "revoked", "expired", "signature", "malformed"]);

export function clickAllowed(button) {
  return Boolean(button) && button.owner === "openmapseo" && typeof button.action === "string" && ACTIONS.has(button.action);
}

export function reduce(state, action) {
  if (!action || typeof action !== "object") return state;
  if (action.kind === "publish" || action.kind === "open-photo" || action.kind === "scroll") return state;
  if (action.kind === "notice") return { ...state, notice: UNPAIRED_CODES.has(action.code) ? "signedOut" : action.code ? "failed" : null };
  if (action.kind === "enable-photos") return { ...state, photosOn: action.enabled === true };
  if (action.kind === "profile") return { ...state, screen: "profile", profile: action.profile ?? null, notice: null };
  if (action.kind === "analysis") return { ...state, screen: "analysis", analysis: action.analysis ?? null, notice: null };
  if (action.kind === "questions") return { ...state, screen: "questions", questions: Array.isArray(action.questions) ? action.questions : [] };
  if (action.kind === "photos") {
    if (!state.photosOn) return { ...state, screen: "photos", photos: { enabled: false, photosByMonth: {}, lastYear: 0 } };
    return { ...state, screen: "photos", photos: action.photos ?? null };
  }
  return state;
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

  return { title: msg("panel_title"), rows: rows, buttons: buttons };
}

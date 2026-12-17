import { REVIEWS_LIMIT, REVIEWS_PRICE_PER_100, CARD_PRICE, CATEGORIES_PRICE, HOTEL_PRICE, POSTS_PRICE } from "./prices.mjs";

const HOTEL = /\b(hotel|hostel|motel|resort|inn|pousada|hospedaje|albergue|apart-?hotel)\b/i;

export function searchLink(cid) {
  if (typeof cid !== "string" || !/^[0-9]{5,25}$/.test(cid)) return null;
  return `https://local.google.com/place?id=${cid}&use=srp`;
}

export function listCategories(cards) {
  const times = new Map();
  for (const card of cards ?? []) {
    if (!card?.category) continue;
    times.set(card.category, (times.get(card.category) ?? 0) + 1);
  }
  return [...times].map(([category, n]) => ({ category, times: n })).sort((a, b) => b.times - a.times);
}

function place(request) {
  const q = {};
  if (typeof request.placeId === "string") q.placeId = request.placeId;
  if (typeof request.cid === "string") q.cid = request.cid;
  if (typeof request.featureId === "string") q.fid = request.featureId;
  if (typeof request.latitude === "number" && typeof request.longitude === "number") {
    q.lat = String(request.latitude);
    q.lng = String(request.longitude);
  }
  if (typeof request.label === "string") q.name = request.label;
  return q;
}

function link(appOrigin, path, q) {
  const url = new URL(path, `${appOrigin}/`);
  for (const [key, value] of Object.entries(q)) url.searchParams.set(key, value);
  return url.href;
}

export function shortcuts(request, appOrigin, texts, category = null) {
  if (!appOrigin || !/^https?:\/\//.test(appOrigin) || !request?.kind) return [];
  const msg = (key) => texts[key].message;
  const cost = (n) => `${n} ${msg("panel_credits")}`;
  const output = [];
  const add = (id, label, price, path, q) =>
    output.push({ owner: "openmapseo", action: "shortcut", id, label: `${label} · ${price}`, href: link(appOrigin, path, q) });

  if (request.kind === "list" && request.search && typeof request.centerLat === "number" && typeof request.centerLng === "number") {
    add("categories-keyword", msg("panel_cat_word"), cost(CATEGORIES_PRICE), "/app/categories", {
      mode: "keyword",
      q: request.search,
      lat: String(request.centerLat),
      lng: String(request.centerLng),
    });
  }
  const hasPlace = Boolean(request.placeId || request.cid);
  if (request.kind === "profile" && hasPlace) {
    const q = place(request);
    if (request.placeId) add("pre-analysis", msg("panel_pre_open"), `2–5 ${msg("panel_credits")}`, "/app/pre-analysis", { placeId: request.placeId });
    add("categories-profile", msg("panel_cat_profile"), cost(CATEGORIES_PRICE), "/app/categories", { mode: "profile", ...q });
    add("reviews", msg("panel_reviews_an"), `${msg("panel_up_to")} ${cost((REVIEWS_LIMIT / 100) * REVIEWS_PRICE_PER_100)}`, "/app/reviews/analyze", {
      ...q,
      limit: String(REVIEWS_LIMIT),
    });
    add("posts", msg("panel_posts_an"), cost(POSTS_PRICE), "/app/posts/analyze", q);
    if (request.placeId) add("card", msg("panel_card"), cost(CARD_PRICE), "/app/review-card", q);
    const isHotel = HOTEL.test(`${category ?? ""} ${request.category ?? ""} ${request.label ?? ""}`);
    if (isHotel) add("hotel", msg("panel_hotel"), cost(HOTEL_PRICE), "/app/reviews/analyze", { ...q, hotel: "1" });
  }
  return output;
}

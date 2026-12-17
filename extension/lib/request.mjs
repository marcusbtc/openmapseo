import { number } from "./cards.mjs";
import { readUrl } from "./urls.mjs";

function cleanText(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text || /<[a-z!/]/i.test(text)) return null;
  return text;
}

export function requestFromReading(reading) {
  const url = readUrl(typeof reading?.href === "string" ? reading.href : "");
  const cards = number(reading?.cards);
  const questions = [];
  if (Array.isArray(reading?.questions)) {
    for (const item of reading.questions) {
      const text = cleanText(item?.text);
      if (!text) continue;
      const id = cleanText(item?.id) ?? String(questions.length + 1);
      questions.push({ id, text: text });
    }
  }
  return {
    kind: url?.kind ?? null,
    cid: url?.cid ?? null,
    placeId: url?.placeId ?? null,
    latitude: url?.latitude ?? null,
    longitude: url?.longitude ?? null,
    search: cleanText(reading?.search) ?? url?.search ?? null,
    kgId: url?.kgId ?? cleanText(reading?.kgId),
    invite: reading?.invite === true,
    label: url?.label ?? null,
    featureId: url?.featureId ?? null,
    centerLat: url?.centerLat ?? null,
    centerLng: url?.centerLng ?? null,
    category: cleanText(reading?.category),
    cards: cards,
    questions: questions,
  };
}

export function profileBody(request) {
  return {
    cid: request.cid,
    placeId: request.placeId,
    latitude: request.latitude,
    longitude: request.longitude,
    search: request.search,
    invite: request.invite,
    kgId: request.kgId,
  };
}

export function requestWithProfile(request, profile) {
  if (!profile || typeof profile !== "object" || request.placeId) return request;
  const placeId = profile.placeId;
  if (typeof placeId !== "string" || !/^[A-Za-z0-9_-]{8,200}$/.test(placeId)) return request;
  return { ...request, placeId };
}

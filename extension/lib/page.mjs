function list(doc, selector) {
  return Array.from(doc.querySelectorAll(selector));
}

function text(no) {
  let output = "";
  for (const child of Array.from(no.childNodes)) {
    if (child.nodeType === 1 && child.classList.contains("og-rank")) continue;
    output += child.textContent ?? "";
  }
  return output;
}

function visible(no) {
  if (typeof no.getBoundingClientRect !== "function") return true;
  const box = no.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

const RESULTS = "[data-item-id], [role='article']";
const FEED_RESULTS = "[role='feed'] [role='article']";

function resultNodes(doc) {
  const inFeed = list(doc, FEED_RESULTS).filter(visible);
  return inFeed.length > 0 ? inFeed : list(doc, RESULTS).filter(visible);
}

export function hasResultFeed(doc) {
  return list(doc, FEED_RESULTS).some(visible);
}

export function readPage(doc) {
  const href = doc.location?.href ?? "";
  const field = doc.querySelector("input[name='q']");
  const search = field && "value" in field && typeof field.value === "string" ? field.value : null;
  const cards = [];
  for (const no of resultNodes(doc)) {
    const box = no.getBoundingClientRect();
    const title = (no.getAttribute("aria-label") || no.querySelector("a[aria-label]")?.getAttribute("aria-label") || text(no)).trim();
    const categoryNode = no.querySelector("[data-category]");
    cards.push({
      title: title,
      category: categoryNode ? text(categoryNode).trim() : cardCategory(no),
      width: box.width,
      height: box.height,
    });
  }
  const questions = [];
  for (const no of list(doc, "[data-question]")) {
    const content = text(no).trim();
    if (!content) continue;
    questions.push({ id: no.getAttribute("data-question") || String(questions.length + 1), text: content });
  }
  let kgId = null;
  for (const anchor of list(doc, "a[href]")) {
    const destination = anchor.getAttribute("href") || "";
    const finding = destination.match(/[?&]kgmid=([^&]+)/);
    if (finding) {
      kgId = decodeURIComponent(finding[1]);
      break;
    }
  }
  const categoryButton = doc.querySelector("button[jsaction*='category']");
  return {
    href,
    search: search,
    category: categoryButton ? text(categoryButton).trim() || null : null,
    cards: cards,
    questions: questions,
    invite: Boolean(doc.querySelector("[data-invite]")),
    kgId,
  };
}

const CAPTION_DATE = /[-–·]\s*(\p{L}+\.?(?:\s+de)?\s+\d{4})$/u;

export function datesOnScreen(doc) {
  const output = [];
  for (const no of list(doc, "time, [data-photo-date]")) {
    const value = no.getAttribute("datetime") || no.getAttribute("data-photo-date") || text(no);
    if (value.trim()) output.push(value.trim());
  }
  for (const no of list(doc, "div, span")) {
    if (no.children.length > 0) continue;
    const caption = (no.textContent ?? "").trim();
    if (caption.length > 60) continue;
    const found = caption.match(CAPTION_DATE);
    if (found) output.push(found[1]);
  }
  return output;
}

export function stamp(doc, cards) {
  const nodes = resultNodes(doc);
  cards.forEach((card, index) => {
    const no = nodes[index];
    if (!no) return;
    const current = no.querySelector(":scope > .og-rank");
    if (current) {
      if (current.textContent !== String(card.rank)) current.textContent = String(card.rank);
      return;
    }
    const badge = doc.createElement("span");
    badge.className = "og-rank";
    badge.textContent = String(card.rank);
    no.prepend(badge);
  });
}

function cardCategory(no) {
  const leaves = Array.from(no.querySelectorAll("*"))
    .filter((el) => el.children.length === 0 && !el.classList.contains("og-rank"))
    .map((el) => (el.textContent ?? "").trim())
    .filter(Boolean);
  const rating = leaves.findIndex((t) => /^\d[.,]\d$/.test(t));
  if (rating < 0) return null;
  for (const t of leaves.slice(rating + 1)) {
    if (/^\(?[\d.,\sK]+\)?$/.test(t) || t === "·") continue;
    if (t.length > 48 || /\d{2,}/.test(t)) return null;
    return t;
  }
  return null;
}

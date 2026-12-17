export function number(list) {
  if (!Array.isArray(list)) return [];
  const output = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const raw = item;
    if (typeof raw.width === "number" && raw.width <= 0) continue;
    if (typeof raw.height === "number" && raw.height <= 0) continue;
    if (typeof raw.title !== "string") continue;
    const title = raw.title.trim();
    if (!title || /<[a-z!/]/i.test(title)) continue;
    const category = typeof raw.category === "string" && raw.category.trim() && !/<[a-z!/]/i.test(raw.category) ? raw.category.trim() : null;
    output.push({ rank: output.length + 1, title: title, category: category });
  }
  return output;
}

export function categoryUrl(category) {
  return `https://www.google.com/maps/search/${encodeURIComponent(category)}`;
}

export function remember(list, profile) {
  const name = typeof profile.name === "string" ? profile.name.trim() : "";
  if (!name || name.includes("@")) return (Array.isArray(list) ? list : []).slice(0, 5);
  const item = {
    name: name,
    placeId: typeof profile.placeId === "string" ? profile.placeId : null,
    cid: typeof profile.cid === "string" ? profile.cid : null,
  };
  const key = `${item.placeId ?? ""}|${item.cid ?? ""}|${item.name}`;
  const previous = (Array.isArray(list) ? list : []).filter((input) => {
    if (!input || typeof input !== "object") return false;
    const current = input;
    const currentName = typeof current.name === "string" ? current.name : "";
    const id = `${typeof current.placeId === "string" ? current.placeId : ""}|${typeof current.cid === "string" ? current.cid : ""}|${currentName}`;
    return id !== key;
  });
  return [item, ...previous].slice(0, 5);
}

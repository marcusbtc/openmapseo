export function copyText(doc, text) {
  const area = doc.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  doc.body.append(area);
  area.select();
  const ok = doc.execCommand("copy");
  area.remove();
  return ok === true;
}

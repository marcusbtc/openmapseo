export function draw(host, model, options) {
  const doc = host.ownerDocument;
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  const focused = shadow.activeElement?.id ?? null;
  while (shadow.firstChild) shadow.removeChild(shadow.firstChild);
  if (options.stylesheet) {
    const link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = options.stylesheet;
    shadow.append(link);
  }
  const panel = doc.createElement("aside");
  panel.className = "og-panel";
  const header = doc.createElement("header");
  header.className = "og-top";
  const title = doc.createElement("p");
  title.className = "og-brand";
  title.append(brand(doc));
  const name = doc.createElement("span");
  name.textContent = model.title;
  title.append(name);
  header.append(title);
  panel.append(header);
  const top = model.top ?? { rows: [], fields: [], buttons: [] };
  if (top.rows.length > 0 || top.fields.length > 0 || top.buttons.length > 0) {
    const section = doc.createElement("section");
    section.className = "og-export";
    if (top.rows.length > 0) section.append(rowList(doc, top.rows));
    for (const field of top.fields) section.append(fieldBlock(doc, field, options));
    if (top.buttons.length > 0) section.append(buttonList(doc, top.buttons, options));
    panel.append(section);
  }
  panel.append(rowList(doc, model.rows));
  const actions = buttonList(doc, model.buttons, options);
  panel.append(actions);
  shadow.append(panel);
  if (focused) shadow.getElementById(focused)?.focus();
}

function rowList(doc, rows) {
  const list = doc.createElement("dl");
  for (const row of rows) {
    const block = doc.createElement("div");
    const label = doc.createElement("dt");
    label.textContent = row.label;
    block.append(label);
    if (row.value) {
      const value = doc.createElement("dd");
      value.textContent = row.value;
      block.append(value);
    }
    list.append(block);
  }
  return list;
}

function buttonList(doc, buttons, options) {
  const actions = doc.createElement("div");
  actions.className = "og-actions";
  for (const button of buttons) {
    const label = typeof button.label === "string" ? button.label : "";
    if (typeof button.href === "string" && button.href) {
      const anchor = doc.createElement("a");
      anchor.className = "og-sec";
      anchor.href = button.href;
      if (typeof button.download === "string" && button.download) {
        anchor.download = button.download;
      } else {
        anchor.target = "_blank";
        anchor.rel = "noreferrer";
      }
      anchor.textContent = label;
      actions.append(anchor);
      continue;
    }
    const el = doc.createElement("button");
    el.type = "button";
    el.className = button.primary === true ? "og-first" : buttonStyle(button.action);
    el.textContent = label;
    el.addEventListener("click", () => options.onClick?.(button));
    actions.append(el);
  }
  return actions;
}

function fieldBlock(doc, field, options) {
  const block = doc.createElement("div");
  block.className = "og-field";
  const id = `og-field-${field.id}`;
  const label = doc.createElement("label");
  label.htmlFor = id;
  label.textContent = field.label;
  const input = doc.createElement("input");
  input.id = id;
  input.type = "number";
  input.inputMode = "numeric";
  input.min = String(field.min);
  input.max = String(field.max);
  input.value = String(field.value);
  input.addEventListener("input", () => options.onInput?.(field.id, input.value));
  block.append(label, input);
  return block;
}

export function buttonStyle(action) {
  if (action === "read-profile" || action === "analyze-quick" || action === "analyze-full") return "og-first";
  if (action === "copy" || action === "copy-link") return "og-third";
  return "og-sec";
}

const SVG = "http://www.w3.org/2000/svg";

function brand(doc) {
  const svg = doc.createElementNS(SVG, "svg");
  svg.setAttribute("width", "24");
  svg.setAttribute("height", "24");
  svg.setAttribute("viewBox", "4 3 40 40");
  svg.setAttribute("aria-hidden", "true");
  const pin = doc.createElementNS(SVG, "path");
  pin.setAttribute("class", "og-pin");
  pin.setAttribute("d", "M24 5a14 14 0 0 0-14 14c0 9.6 14 23 14 23s14-13.4 14-23A14 14 0 0 0 24 5z");
  const empty = doc.createElementNS(SVG, "circle");
  empty.setAttribute("class", "og-empty");
  empty.setAttribute("cx", "23");
  empty.setAttribute("cy", "18");
  empty.setAttribute("r", "7.7");
  const point = doc.createElementNS(SVG, "circle");
  point.setAttribute("class", "og-dot");
  point.setAttribute("cx", "23");
  point.setAttribute("cy", "18");
  point.setAttribute("r", "5.1");
  svg.append(pin, empty, point);
  return svg;
}

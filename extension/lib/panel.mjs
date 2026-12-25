const SVG = "http://www.w3.org/2000/svg";
const DEPTHS = ["quick", "full"];

export function draw(host, { texts, server, busy, stylesheet, onAnalyze }) {
  const doc = host.ownerDocument;
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  const link = shadow.querySelector("link") ?? styles(doc, stylesheet);
  const panel = element(doc, "section", "panel");
  panel.setAttribute("aria-label", texts.name);
  for (const depth of DEPTHS) {
    const button = element(doc, "button", depth);
    button.type = "button";
    button.disabled = busy !== null;
    const words = element(doc, "span", "words");
    words.append(element(doc, "span", "label", busy === depth ? texts.opening : texts[depth]));
    if (server[depth] !== null) words.append(element(doc, "span", "price", texts.credits(server[depth])));
    button.append(mark(doc), words);
    button.addEventListener("click", () => onAnalyze(depth));
    panel.append(button);
  }
  shadow.replaceChildren(link, panel);
}

export function placeHost(host, { where, before }) {
  host.dataset.where = where;
  if (host.isConnected && host.nextSibling === before) return;
  before.before(host);
}

function styles(doc, href) {
  const link = doc.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  return link;
}

function element(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function mark(doc) {
  const svg = doc.createElementNS(SVG, "svg");
  for (const [name, value] of [["width", "18"], ["height", "18"], ["viewBox", "4 3 40 40"], ["aria-hidden", "true"]]) svg.setAttribute(name, value);
  const pin = doc.createElementNS(SVG, "path");
  pin.setAttribute("class", "pin");
  pin.setAttribute("d", "M24 5a14 14 0 0 0-14 14c0 9.6 14 23 14 23s14-13.4 14-23A14 14 0 0 0 24 5z");
  svg.append(pin, circle(doc, "hole", "7.7"), circle(doc, "dot", "5.1"));
  return svg;
}

function circle(doc, className, radius) {
  const node = doc.createElementNS(SVG, "circle");
  for (const [name, value] of [["class", className], ["cx", "23"], ["cy", "18"], ["r", radius]]) node.setAttribute(name, value);
  return node;
}

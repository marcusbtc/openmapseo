(() => {
  "use strict";

  const PROTOCOL_VERSION = "2026-01-26";
  const INITIALIZE_ID = 1;
  const LANGUAGE_LOCALES = { pt: "pt-BR", es: "es" };
  const FALLBACK_LOCALE = "en";

  const config = JSON.parse(document.getElementById("config").textContent);
  const root = document.getElementById("card");

  let context = {};
  let args = {};
  let outcome = { kind: "waiting" };
  let view = null;
  let reportedHeight = 0;

  const languageOf = (tag) => String(tag).toLowerCase().split("-")[0];

  function hostTag() {
    try {
      return Intl.getCanonicalLocales(context.locale || navigator.language || FALLBACK_LOCALE)[0] ?? FALLBACK_LOCALE;
    } catch {
      return FALLBACK_LOCALE;
    }
  }

  const locale = () => LANGUAGE_LOCALES[languageOf(hostTag())] ?? FALLBACK_LOCALE;
  const formatTag = () => (languageOf(hostTag()) === languageOf(locale()) ? hostTag() : locale());

  function say(key, values = {}) {
    const text = config.texts[locale()][key] ?? "";
    return text.replace(/\{(\w+)\}/g, (placeholder, name) => (Object.hasOwn(values, name) ? String(values[name]) : placeholder));
  }

  const number = (value, digits = 0) => new Intl.NumberFormat(formatTag(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  const kilometers = (value) => new Intl.NumberFormat(formatTag(), { maximumFractionDigits: 1 }).format(value);
  const percent = (value) => new Intl.NumberFormat(formatTag(), { style: "percent" }).format(value / 100);

  function formatDate(value, options) {
    const moment = new Date(value);
    if (Number.isNaN(moment.getTime())) return "";
    try {
      return new Intl.DateTimeFormat(formatTag(), options).format(moment);
    } catch {
      return new Intl.DateTimeFormat(formatTag(), { ...options, timeZone: "UTC" }).format(moment);
    }
  }

  const date = (value) => formatDate(value, { dateStyle: "medium", timeZone: context.timeZone });
  const day = (value) => formatDate(`${value}T00:00:00Z`, { dateStyle: "medium", timeZone: "UTC" });
  const dateTime = (value, timeZone) => formatDate(value, { dateStyle: "medium", timeStyle: "short", timeZone: timeZone ?? context.timeZone });

  function el(tag, properties = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(properties)) {
      if (value === undefined || value === null || value === false) continue;
      if (name === "style") for (const [property, setting] of Object.entries(value)) node.style.setProperty(property, setting);
      else node.setAttribute(name, value);
    }
    node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== ""));
    return node;
  }

  const heading = (title, ...details) => el("header", { class: "head" }, el("h1", {}, title), details.filter(Boolean).length ? el("p", { class: "quiet" }, details.filter(Boolean).join(" · ")) : null);
  const status = (text, tone) => el("span", { class: "status", "data-tone": tone }, text);
  const message = (text, detail) => el("div", { class: "message", role: "status" }, el("p", {}, text), detail ? el("p", { class: "quiet" }, detail) : null);
  const fact = (label, value, note) => el("div", { class: "fact" }, el("dt", {}, label), el("dd", { class: "value" }, value), note ? el("dd", { class: "quiet" }, note) : null);
  const facts = (...items) => el("dl", { class: "facts" }, ...items);

  function stars(count) {
    const filled = Math.max(0, Math.min(5, Math.round(count)));
    return el("span", { class: "stars", role: "img", "aria-label": say("outOfFive", { n: filled }) }, el("span", { class: "filled" }, "★".repeat(filled)), el("span", {}, "★".repeat(5 - filled)));
  }

  function failure(result) {
    const text = result?.content?.find((block) => block.type === "text")?.text;
    return message(say("failed"), result?._meta?.error?.message ?? text);
  }

  function body() {
    if (outcome.kind === "waiting") return view.waiting?.(args) ?? message(say("loading"));
    if (outcome.kind === "cancelled") return message(say("cancelled"));
    if (outcome.result.isError) return failure(outcome.result);
    const data = outcome.result.structuredContent;
    return (data ? view.ready(data, args) : null) ?? message(say("empty"));
  }

  function safeBody() {
    try {
      return body();
    } catch (error) {
      console.error(error);
      return message(say("empty"));
    }
  }

  function draw() {
    root.setAttribute("aria-busy", String(outcome.kind === "waiting"));
    document.documentElement.lang = locale();
    root.replaceChildren(...[safeBody()].flat().filter(Boolean));
  }

  const post = (content) => window.parent.postMessage({ jsonrpc: "2.0", ...content }, "*");

  function reportHeight() {
    const height = Math.ceil(root.getBoundingClientRect().height);
    if (height === reportedHeight) return;
    reportedHeight = height;
    post({ method: "ui/notifications/size-changed", params: { height } });
  }

  function changeContext(changes) {
    context = { ...context, ...changes };
    if (context.theme === "light" || context.theme === "dark") document.documentElement.dataset.theme = context.theme;
    if ("locale" in changes || "timeZone" in changes) draw();
  }

  function finish(next) {
    outcome = next;
    draw();
  }

  const NOTIFICATIONS = new Map([
    ["ui/notifications/tool-input", (params) => { args = params.arguments ?? {}; draw(); }],
    ["ui/notifications/tool-result", (params) => finish({ kind: "answered", result: params })],
    ["ui/notifications/tool-cancelled", () => finish({ kind: "cancelled" })],
    ["ui/notifications/host-context-changed", changeContext],
  ]);
  const EMPTY_ANSWERS = new Set(["ui/resource-teardown", "ping"]);

  function connected(result) {
    changeContext(result.hostContext ?? {});
    post({ method: "ui/notifications/initialized" });
    new ResizeObserver(reportHeight).observe(root);
  }

  function receive({ source, data }) {
    if (source !== window.parent || data?.jsonrpc !== "2.0") return;
    if (data.method === undefined) {
      if (data.id === INITIALIZE_ID && data.result) connected(data.result);
    } else if (data.id === undefined) {
      NOTIFICATIONS.get(data.method)?.(data.params ?? {});
    } else if (EMPTY_ANSWERS.has(data.method)) {
      post({ id: data.id, result: {} });
    } else {
      post({ id: data.id, error: { code: -32601, message: "Method not supported" } });
    }
  }

  function start(widgetView) {
    view = widgetView;
    draw();
    window.addEventListener("message", receive);
    post({ id: INITIALIZE_ID, method: "ui/initialize", params: { appInfo: { name: `openmapseo-${config.name}`, version: "1.0.0" }, appCapabilities: {}, protocolVersion: PROTOCOL_VERSION } });
  }

  globalThis.chatWidget = { start, say, number, kilometers, percent, date, day, dateTime, el, heading, status, message, fact, facts, stars, grid: config.grid };
})();

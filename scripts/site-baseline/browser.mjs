import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const SCREENSHOT_PATHS = ["/", "/features/grid", "/pricing", "/docs", "/blog"];
const LIGHTHOUSE_PATHS = ["/", "/features/grid", "/pricing", "/docs/getting-started"];
const VIEWPORTS = [
  { width: 1440, height: 900, mobile: false },
  { width: 1024, height: 900, mobile: false },
  { width: 390, height: 844, mobile: true },
];
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

async function launchChrome() {
  const profile = mkdtempSync(join(tmpdir(), "site-baseline-chrome-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--mute-audio", "about:blank"], {
    stdio: ["ignore", "ignore", "pipe"],
  });
  const endpoint = await new Promise((resolve, reject) => {
    let output = "";
    chrome.stderr.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) resolve(match[1]);
    });
    chrome.on("exit", (code) => reject(new Error(`chrome exited with ${code}: ${output}`)));
  });
  const socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let lastId = 0;
  const pending = new Map();
  const listeners = new Set();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(`${message.error.message}`));
      else resolve(message.result);
    } else {
      for (const listener of listeners) listener(message);
    }
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      lastId += 1;
      pending.set(lastId, { resolve, reject });
      socket.send(JSON.stringify({ id: lastId, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  const nextEvent = (method, sessionId) =>
    new Promise((resolve) => {
      const listener = (message) => {
        if (message.method !== method || message.sessionId !== sessionId) return;
        listeners.delete(listener);
        resolve(message.params);
      };
      listeners.add(listener);
    });
  const close = async () => {
    socket.close();
    const exited = once(chrome, "exit");
    chrome.kill();
    await exited;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  return { send, nextEvent, close };
}

const SETTLE_PAGE = `(async () => {
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  await document.fonts.ready;
  for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) {
    scrollTo(0, y);
    await pause(150);
  }
  scrollTo(0, 0);
  const images = [...document.images].filter((image) => !image.complete).map((image) => new Promise((resolve) => { image.onload = image.onerror = resolve; }));
  await Promise.race([Promise.all(images), pause(5000)]);
  await pause(800);
  return document.documentElement.scrollHeight;
})()`;

async function screenshot(browser, url, viewport, file) {
  const { browserContextId } = await browser.send("Target.createBrowserContext", { disposeOnDetach: true });
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.mobile });
  await send("Emulation.setTouchEmulationEnabled", { enabled: viewport.mobile, maxTouchPoints: viewport.mobile ? 5 : 1 });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const loaded = browser.nextEvent("Page.loadEventFired", sessionId);
  await send("Page.navigate", { url });
  await loaded;
  await send("Runtime.evaluate", { expression: SETTLE_PAGE, awaitPromise: true });
  const { cssContentSize } = await send("Page.getLayoutMetrics");
  const height = Math.ceil(cssContentSize.height);
  const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: viewport.width, height, scale: 1 } });
  writeFileSync(file, Buffer.from(data, "base64"));
  await browser.send("Target.closeTarget", { targetId });
  await browser.send("Target.disposeBrowserContext", { browserContextId });
  return { width: viewport.width, height };
}

function slugOf(path) {
  return path === "/" ? "home" : path.slice(1).replaceAll("/", "-");
}

export async function takeScreenshots(base, out) {
  const folder = join(out, "screenshots");
  mkdirSync(folder, { recursive: true });
  const browser = await launchChrome();
  const shots = [];
  try {
    for (const path of SCREENSHOT_PATHS) {
      for (const viewport of VIEWPORTS) {
        const name = `${slugOf(path)}-${viewport.width}.png`;
        const size = await screenshot(browser, new URL(path, base).href, viewport, join(folder, name));
        shots.push({ path, file: `screenshots/${name}`, viewport: `${viewport.width}x${viewport.height}`, fullHeight: size.height });
        console.log(`screenshot ${name} ${viewport.width}x${size.height}`);
      }
    }
  } finally {
    await browser.close();
  }
  return shots;
}

function median(values) {
  const sorted = values.filter((value) => typeof value === "number").sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function lighthouseMetrics(report) {
  const requests = report.audits["network-requests"]?.details?.items ?? [];
  const sum = (type, field) => requests.filter((request) => request.resourceType === type).reduce((total, request) => total + (request[field] ?? 0), 0);
  const kb = (bytes) => Math.round((bytes / 1024) * 10) / 10;
  return {
    performance: Math.round((report.categories.performance?.score ?? NaN) * 100),
    accessibility: Math.round((report.categories.accessibility?.score ?? NaN) * 100),
    lcpMs: Math.round(report.audits["largest-contentful-paint"].numericValue),
    cls: Math.round(report.audits["cumulative-layout-shift"].numericValue * 1000) / 1000,
    tbtMs: Math.round(report.audits["total-blocking-time"].numericValue),
    scriptTransferKb: kb(sum("Script", "transferSize")),
    scriptResourceKb: kb(sum("Script", "resourceSize")),
    documentTransferKb: kb(sum("Document", "transferSize")),
    documentResourceKb: kb(sum("Document", "resourceSize")),
    benchmarkIndex: report.environment?.benchmarkIndex ?? null,
    runtimeError: report.runtimeError?.code ?? null,
    warnings: report.runWarnings ?? [],
  };
}

export async function runLighthouse(base, runs) {
  const run = promisify(execFile);
  const folder = mkdtempSync(join(tmpdir(), "site-baseline-lighthouse-"));
  const samples = Object.fromEntries(LIGHTHOUSE_PATHS.map((path) => [path, []]));
  try {
    for (let round = 1; round <= runs; round += 1) {
      for (const path of LIGHTHOUSE_PATHS) {
        const output = join(folder, `${slugOf(path)}-${round}.json`);
        const args = ["-y", "lighthouse@12", new URL(path, base).href, "--only-categories=performance,accessibility", "--output=json", `--output-path=${output}`, "--chrome-flags=--headless=new", "--quiet"];
        await run("npx", args, { env: { ...process.env, CHROME_PATH: CHROME }, maxBuffer: 64 * 1024 * 1024 });
        const report = JSON.parse(readFileSync(output, "utf8"));
        const metrics = { round, lighthouseVersion: report.lighthouseVersion, ...lighthouseMetrics(report) };
        samples[path].push(metrics);
        rmSync(output);
        console.log(`lighthouse ${path} round ${round}: perf ${metrics.performance} a11y ${metrics.accessibility} lcp ${metrics.lcpMs} tbt ${metrics.tbtMs} cls ${metrics.cls}`);
      }
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  const fields = ["performance", "accessibility", "lcpMs", "cls", "tbtMs", "scriptTransferKb", "scriptResourceKb", "documentTransferKb", "documentResourceKb", "benchmarkIndex"];
  const pages = LIGHTHOUSE_PATHS.map((path) => {
    const list = samples[path];
    const summary = {};
    for (const field of fields) {
      const values = list.map((sample) => sample[field]);
      summary[field] = { median: median(values), min: Math.min(...values), max: Math.max(...values) };
    }
    return { path, runs: list.length, median: Object.fromEntries(fields.map((field) => [field, summary[field].median])), range: summary, samples: list };
  });
  return { formFactor: "mobile", throttling: "simulated (Lighthouse default)", categories: ["performance", "accessibility"], runsPerPage: runs, pages };
}

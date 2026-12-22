import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { platform, tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";

const root = new URL("../../../", import.meta.url);

function findChrome(): { bin?: string; motivo: string } {
  const request = process.env.CHROME_PATH?.trim();
  if (request) {
    return existsSync(request)
      ? { bin: request, motivo: "" }
      : { motivo: `CHROME_PATH não existe: ${request}` };
  }
  const candidates = platform() === "darwin"
    ? [
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
      ]
    : platform() === "win32"
      ? [
          "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
          "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
        ]
      : [
          "/usr/local/bin/google-chrome",
          "/usr/bin/google-chrome",
          "/usr/bin/google-chrome-stable",
          "/usr/bin/chromium",
          "/usr/bin/chromium-browser",
        ];
  const bin = candidates.find((path) => existsSync(path));
  return bin
    ? { bin, motivo: "" }
    : { motivo: "Chrome ausente. Defina CHROME_PATH com o binário do Chrome." };
}

const chrome = findChrome();

function page(): string {
  const dir = mkdtempSync(join(tmpdir(), "demo-largura-"));
  const file = join(dir, "demo.html");
  const href = (path: string) => new URL(path, root).href;
  writeFileSync(
    file,
    `<!doctype html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${href("src/ui/styles/tokens.css")}">
<link rel="stylesheet" href="${href("src/ui/styles/globals.css")}">
<link rel="stylesheet" href="${href("src/features/site/site.css")}">
</head>
<body>
<div class="showcase">
  <div class="shell">
    <section class="hero">
      <div class="hero-inner">
        <div class="hero-copy">
          <h1>More customers from Google Maps</h1>
          <p class="sub">Connect your profile and see the first read in 2 minutes.</p>
          <figure class="example">
            <figcaption>Example</figcaption>
            <pre><code><span class="example-prompt">› check Padaria do Largo</span>
keyword         points   average
french bread    49       4
category        Bakery
health          72
quick read      2 credits
palabra         puntos   media
categoría       Panadería
lectura rápida  2 créditos</code></pre>
          </figure>
        </div>
      </div>
    </section>
  </div>
</div>
</body>
</html>`,
  );
  return file;
}

const CHROME_TIMEOUT_MS = 60_000;
const LAYOUT_TIMEOUT_MS = 10_000;

function launchChrome(): Promise<{ port: number; close: () => void }> {
  const chromeProc = spawn(chrome.bin!, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    `--remote-debugging-port=0`,
    "--user-data-dir=" + mkdtempSync(join(tmpdir(), "demo-chrome-")),
    "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const close = () => void chromeProc.kill();
  return new Promise((resolve, reject) => {
    let error = "";
    const fail = (reason: string) => {
      clearTimeout(timer);
      close();
      reject(new Error(`${reason}. stderr do Chrome: ${error.trim().slice(-2000) || "vazio"}`));
    };
    const timer = setTimeout(() => fail(`chrome não abriu em ${CHROME_TIMEOUT_MS / 1000} s`), CHROME_TIMEOUT_MS);
    chromeProc.stderr.on("data", (block) => {
      error += block.toString();
      const port = error.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
      if (!port) return;
      clearTimeout(timer);
      resolve({ port: Number(port[1]), close });
    });
    chromeProc.on("error", (cause) => fail(`chrome não iniciou: ${cause.message}`));
    chromeProc.on("exit", (code, signal) => fail(`chrome saiu antes de abrir (código ${code}, sinal ${signal})`));
  });
}

type Cdp = { id?: number; result?: { result?: { value?: string }; exceptionDetails?: { text?: string } } };

type Measure = {
  ready: boolean;
  limite: number;
  largos: { cls: string; direita: number }[];
  cortados: { cls: string; scroll: number; caixa: number }[];
  quebradas: string[];
};

function readFindings(output: Cdp, width: number): string[] {
  const value = output.result?.result?.value;
  if (!value) return [output.result?.exceptionDetails?.text ?? "the page returned no measure"];
  const read = JSON.parse(value) as Measure;
  if (!read.ready) return ["the page did not finish loading"];
  if (read.limite !== width) return [`the viewport is ${read.limite}px, not ${width}px`];
  return [
    ...read.largos.map((item) => `${item.cls || "sem classe"} termina em ${item.direita}px num viewport de ${read.limite}px`),
    ...read.cortados.map((item) => `exemplo corta o texto: ${item.scroll}px em ${item.caixa}px`),
    ...read.quebradas.map((keyword) => `o título quebra "${keyword}" no meio`),
  ];
}

async function check(port: number, file: string, width: number): Promise<string[]> {
  const aba = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json() as { webSocketDebuggerUrl: string };
  const ws = new WebSocket(aba.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map<number, (value: Cdp) => void>();
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(String(ev.data)) as Cdp;
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)?.(msg);
      pending.delete(msg.id);
    }
  });
  ws.addEventListener("close", () => pending.forEach((answer) => answer({})));
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", () => reject(new Error("could not connect to the Chrome tab")));
  });
  const send = (method: string, params: object = {}) => new Promise<Cdp>((resolve) => {
    if (ws.readyState !== WebSocket.OPEN) return resolve({});
    const msgId = ++id;
    pending.set(msgId, resolve);
    ws.send(JSON.stringify({ id: msgId, method, params }));
  });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: true });
  await send("Page.navigate", { url: pathToFileURL(file).href });
  const measure = () => send("Runtime.evaluate", {
    expression: `(() => {
      const limite = document.documentElement.clientWidth;
      const largos = [...document.querySelectorAll(".showcase, .showcase *")]
        .map((el) => {
          const caixa = el.getBoundingClientRect();
          return { cls: el.className, direita: Math.round(caixa.right) };
        })
        .filter((item) => item.direita > limite + 1);
      const cortados = [...document.querySelectorAll(".example pre")]
        .filter((el) => el.scrollWidth > el.clientWidth)
        .map((el) => ({ cls: el.className, scroll: el.scrollWidth, caixa: el.clientWidth }));
      const titulo = document.querySelector(".hero h1");
      const no = titulo?.firstChild;
      const quebradas = [];
      if (no && no.nodeType === Node.TEXT_NODE) {
        const texto = no.textContent || "";
        for (const achado of texto.matchAll(/\\S+/g)) {
          const faixa = document.createRange();
          faixa.setStart(no, achado.index);
          faixa.setEnd(no, achado.index + achado[0].length);
          if (faixa.getClientRects().length > 1) quebradas.push(achado[0]);
        }
      }
      const ready = document.readyState === "complete" && document.querySelector(".showcase") !== null;
      return JSON.stringify({ ready, limite, largos, cortados, quebradas });
    })()`,
    returnByValue: true,
  });
  const deadline = Date.now() + LAYOUT_TIMEOUT_MS;
  let findings = ["the page was never measured"];
  while (findings.length > 0 && Date.now() < deadline) {
    findings = readFindings(await measure(), width);
    if (findings.length > 0) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  ws.close();
  return findings;
}

describe("the demo fits a narrow screen", () => {
  it("no element goes past the viewport at 320 and 390", { skip: chrome.bin ? false : chrome.motivo }, async () => {
    const file = page();
    const { port, close: closePanel } = await launchChrome();
    try {
      for (const width of [320, 390]) {
        const findings = await check(port, file, width);
        assert.deepEqual(findings, [], `${width}px`);
      }
    } finally {
      closePanel();
    }
  });
});

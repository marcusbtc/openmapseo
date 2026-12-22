import vm from "node:vm";

import { widgetHtml } from "./document";
import { WIDGETS } from "./widgets";

type Message = { id?: number; method?: string; params?: Record<string, unknown>; result?: unknown; error?: { code: number } };
type Child = FakeElement | string;

export class FakeElement {
  readonly attributes = new Map<string, string>();
  readonly dataset: Record<string, string> = {};
  readonly properties = new Map<string, string>();
  readonly style = { setProperty: (name: string, value: string) => void this.properties.set(name, value) };
  children: Child[] = [];
  lang = "";
  height = 120;

  constructor(
    readonly tag: string,
    private readonly source = "",
  ) {}

  get textContent(): string {
    return this.source || this.children.map((child) => (typeof child === "string" ? child : child.textContent)).join("");
  }

  set innerHTML(_: string) {
    throw new Error("A view must not write HTML");
  }

  setAttribute(name: string, value: unknown) {
    this.attributes.set(name, String(value));
  }

  append(...children: Child[]) {
    this.children.push(...children);
  }

  replaceChildren(...children: Child[]) {
    this.children = children;
  }

  addEventListener() {}

  getBoundingClientRect() {
    return { height: this.height };
  }

  all(matches: (element: FakeElement) => boolean): FakeElement[] {
    const inner = this.children.flatMap((child) => (typeof child === "string" ? [] : [...(matches(child) ? [child] : []), ...child.all(matches)]));
    return inner;
  }

  byClass(name: string): FakeElement[] {
    return this.all((element) => (element.attributes.get("class") ?? "").split(" ").includes(name));
  }

  byTag(tag: string): FakeElement[] {
    return this.all((element) => element.tag === tag);
  }
}

const scriptsOf = (html: string) => [...html.matchAll(/<script>\n([\s\S]*?)<\/script>/g)].map((match) => match[1]!);
const configOf = (html: string) => /<script type="application\/json" id="config">([\s\S]*?)<\/script>/.exec(html)![1]!;

export function openCard(name: string, hostContext: Record<string, unknown> = { theme: "light", locale: "en-US", timeZone: "UTC" }) {
  const html = widgetHtml(WIDGETS.find((widget) => widget.name === name)!);
  const card = new FakeElement("main");
  const page = new FakeElement("html");
  const config = new FakeElement("script", configOf(html));
  const sent: Message[] = [];
  const parent = { postMessage: (message: Message) => sent.push(structuredClone(message)) };
  let receive: (event: { source: unknown; data: unknown }) => void = () => undefined;
  const context = vm.createContext({
    document: { documentElement: page, getElementById: (id: string) => (id === "config" ? config : card), createElement: (tag: string) => new FakeElement(tag) },
    window: { parent, addEventListener: (_: string, listener: typeof receive) => void (receive = listener) },
    navigator: { language: "es-MX" },
    ResizeObserver: class {
      constructor(private readonly measure: () => void) {}
      observe() {
        this.measure();
      }
    },
    URL,
    console,
  });
  for (const script of scriptsOf(html)) vm.runInContext(script, context);

  const post = (data: object, source: unknown = parent) => receive({ source, data: { jsonrpc: "2.0", ...data } });
  const notify = (method: string, params: object) => post({ method: `ui/notifications/${method}`, params });
  const handshake = () => post({ id: sent[0]!.id, result: { protocolVersion: "2026-01-26", hostInfo: { name: "test", version: "1" }, hostCapabilities: {}, hostContext } });

  return { card, page, sent, post, notify, handshake };
}

export function answered(name: string, structuredContent: object, input: object = {}, hostContext?: Record<string, unknown>): FakeElement {
  const opened = openCard(name, hostContext);
  opened.handshake();
  opened.notify("tool-input", { arguments: input });
  opened.notify("tool-result", { content: [{ type: "text", text: JSON.stringify(structuredContent) }], structuredContent, isError: false });
  return opened.card;
}

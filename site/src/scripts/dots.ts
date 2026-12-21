import { motionAllowed } from "./motion";

const SMALLEST_WIDTH = 640;
const TWINKLE_MS = 600;
const LIT_MS = 1200;
const COMET_STEP_MS = 50;
const COMET_TRAIL_MS = 360;
const COMET_REST_MS = [5000, 12000] as const;
const COMET_REACH = 28;
const POINTER_REACH = 16;
const POINTER_HOLD_MS = 450;
const NEXT_KIND: Record<string, string> = { ring: "soft", soft: "solid", solid: "ring" };

type Dot = { node: SVGCircleElement; x: number; y: number };
type Field = { svg: SVGSVGElement; dots: Dot[] };

function pick<T>(items: readonly T[]): T | undefined {
  return items[Math.floor(Math.random() * items.length)];
}

const flashTimers = new WeakMap<Element, number>();

function flash(node: Element, name: string, value: string, ms: number) {
  node.setAttribute(name, value);
  const timers = flashTimers.get(node);
  if (timers) clearTimeout(timers);
  flashTimers.set(node, window.setTimeout(() => node.removeAttribute(name), ms));
}

function cometPath(field: Field): Dot[] {
  const ordered = [...field.dots].sort((a, b) => a.x - b.x);
  let current = pick(ordered.slice(0, Math.max(1, Math.floor(ordered.length / 10))));
  const path: Dot[] = [];
  while (current) {
    path.push(current);
    const from: Dot = current;
    current = ordered
      .filter((dot) => dot.x > from.x && Math.hypot(dot.x - from.x, dot.y - from.y) <= COMET_REACH)
      .sort((a, b) => a.x - b.x + Math.random() * 6 - 3)[0];
  }
  return path;
}

export function animateDots(section: HTMLElement) {
  if (!motionAllowed() || innerWidth < SMALLEST_WIDTH) return;
  const fields: Field[] = [...section.querySelectorAll<SVGSVGElement>(".dot-field")].map((svg) => ({
    svg,
    dots: [...svg.querySelectorAll<SVGCircleElement>("circle")].map((node) => ({ node, x: node.cx.baseVal.value, y: node.cy.baseVal.value })),
  }));
  const all = fields.flatMap((field) => field.dots);
  if (all.length === 0) return;
  let ticker = 0;
  let comet = 0;

  const twinkle = () => {
    for (let count = 0; count < 2; count++) {
      const dot = pick(all);
      if (dot) flash(dot.node, "data-lit", "true", LIT_MS);
    }
    const stepped = pick(all);
    if (stepped) flash(stepped.node, "data-step", NEXT_KIND[stepped.node.dataset.kind ?? "ring"], LIT_MS);
  };

  const launch = () => {
    const field = pick(fields);
    const path = field ? cometPath(field) : [];
    path.forEach((dot, index) => window.setTimeout(() => flash(dot.node, "data-comet", "true", COMET_TRAIL_MS), index * COMET_STEP_MS));
    comet = window.setTimeout(launch, path.length * COMET_STEP_MS + COMET_REST_MS[0] + Math.random() * (COMET_REST_MS[1] - COMET_REST_MS[0]));
  };

  const start = () => {
    if (ticker) return;
    ticker = window.setInterval(twinkle, TWINKLE_MS);
    comet = window.setTimeout(launch, COMET_REST_MS[0] / 2);
  };
  const stop = () => {
    clearInterval(ticker);
    clearTimeout(comet);
    ticker = 0;
  };

  let visible = false;
  const update = () => (visible && !document.hidden ? start() : stop());
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }).observe(section);
  document.addEventListener("visibilitychange", update);

  section.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    for (const field of fields) {
      const box = field.svg.getBoundingClientRect();
      const scale = box.width / field.svg.viewBox.baseVal.width || 1;
      const x = (event.clientX - box.left) / scale;
      const y = (event.clientY - box.top) / scale;
      if (x < -POINTER_REACH || y < -POINTER_REACH || x > box.width / scale + POINTER_REACH || y > box.height / scale + POINTER_REACH) continue;
      for (const dot of field.dots) if (Math.hypot(dot.x - x, dot.y - y) <= POINTER_REACH) flash(dot.node, "data-lit", "true", POINTER_HOLD_MS);
    }
  });
}

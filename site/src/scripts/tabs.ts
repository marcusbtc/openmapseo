import { motionAllowed } from "./motion";

const VISIBLE_SHARE = 0.4;

const STEPS: Record<string, (active: number, last: number) => number> = {
  Home: () => 0,
  End: (_, last) => last,
};

function moves(vertical: boolean): Record<string, (active: number, last: number) => number> {
  const next = (active: number, last: number) => (active === last ? 0 : active + 1);
  const previous = (active: number, last: number) => (active === 0 ? last : active - 1);
  return { ...STEPS, [vertical ? "ArrowDown" : "ArrowRight"]: next, [vertical ? "ArrowUp" : "ArrowLeft"]: previous };
}

export function tabs(root: HTMLElement) {
  const list = root.querySelector<HTMLElement>('[role="tablist"]');
  const items = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  if (!list || items.length === 0) return;
  const panels = items.map((tab) => document.getElementById(tab.getAttribute("aria-controls") ?? ""));
  const shared = new Set(panels).size === 1;
  const keys = moves(list.getAttribute("aria-orientation") === "vertical");
  const last = items.length - 1;
  let active = Math.max(items.findIndex((tab) => tab.getAttribute("aria-selected") === "true"), 0);

  const select = (index: number, focus = false) => {
    active = index;
    items.forEach((tab, position) => {
      tab.setAttribute("aria-selected", String(position === active));
      tab.tabIndex = position === active ? 0 : -1;
    });
    const value = items[active].dataset.value ?? String(active);
    root.dataset.value = value;
    if (shared) {
      panels[0]?.setAttribute("aria-labelledby", items[active].id);
      panels[0]?.querySelectorAll<HTMLElement>("[data-for]").forEach((part) => (part.hidden = part.dataset.for !== value));
    } else {
      panels.forEach((panel, position) => panel && (panel.hidden = position !== active));
    }
    if (focus) items[active].focus();
  };

  items.forEach((tab, index) => {
    tab.addEventListener("click", () => select(index));
    tab.addEventListener("keydown", (event) => {
      const move = keys[event.key];
      if (!move) return;
      event.preventDefault();
      select(move(active, last), true);
    });
  });

  root.dataset.ready = "true";
  const auto = root.hasAttribute("data-auto") && motionAllowed();
  select(auto ? 0 : active);
  if (!auto) return;

  const holds = new Set<string>();
  const hold = (reason: string, on: boolean) => {
    if (on) holds.add(reason);
    else holds.delete(reason);
    root.dataset.paused = String(holds.size > 0);
  };
  hold("view", true);
  root.addEventListener("pointerenter", () => hold("pointer", true));
  root.addEventListener("pointerleave", () => hold("pointer", false));
  root.addEventListener("focusin", () => hold("focus", true));
  root.addEventListener("focusout", (event) => {
    if (!root.contains(event.relatedTarget as Node | null)) hold("focus", false);
  });
  new IntersectionObserver(([entry]) => hold("view", entry.intersectionRatio < VISIBLE_SHARE), { threshold: [0, VISIBLE_SHARE, 1] }).observe(root);
  root.addEventListener("animationend", (event) => {
    if (event.animationName.startsWith("tab-timer") && (event.target as Element).closest('[role="tab"]') === items[active]) select(active === last ? 0 : active + 1);
  });
  root.dataset.auto = "on";
}

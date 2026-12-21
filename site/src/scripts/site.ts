import { isLocale, localeCookie } from "@/platform/i18n/locale";

const SCROLLED_AFTER = 12;
const FOCUS_LANGUAGE = "openmapseo-focar-idioma";

function trackScroll() {
  const root = document.documentElement;
  let frame = 0;
  const update = () => {
    frame = 0;
    root.dataset.scrolled = window.scrollY > SCROLLED_AFTER ? "true" : "false";
  };
  update();
  window.addEventListener("scroll", () => {
    if (!frame) frame = requestAnimationFrame(update);
  }, { passive: true });
}

function revealBands() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const below = [...document.querySelectorAll<HTMLElement>(".showcase .band:not(.band-first)")].filter((band) => band.getBoundingClientRect().top > innerHeight);
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      (entry.target as HTMLElement).dataset.reveal = "shown";
      observer.unobserve(entry.target);
    }
  }, { rootMargin: "0px 0px -12% 0px" });
  for (const band of below) {
    band.dataset.reveal = "waiting";
    observer.observe(band);
  }
}

function menu() {
  const button = document.querySelector<HTMLButtonElement>("[data-menu-button]");
  const panel = document.getElementById("menu-vitrine");
  if (!button || !panel) return;
  const label = button.querySelector<HTMLElement>(".sr");
  const icons = { closed: button.querySelector<HTMLElement>('[data-menu-icon="closed"]'), open: button.querySelector<HTMLElement>('[data-menu-icon="open"]') };
  const set = (open: boolean) => {
    button.setAttribute("aria-expanded", String(open));
    panel.dataset.open = String(open);
    if (icons.closed) icons.closed.style.display = open ? "none" : "contents";
    if (icons.open) icons.open.style.display = open ? "contents" : "none";
    if (label) label.textContent = (open ? label.dataset.closeLabel : label.dataset.openLabel) ?? "";
  };
  button.addEventListener("click", () => set(panel.dataset.open !== "true"));
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && panel.dataset.open === "true") set(false);
  });
}

function languages() {
  const box = document.querySelector<HTMLElement>("[data-langs]");
  const button = box?.querySelector<HTMLButtonElement>(".langs-button");
  const list = box?.querySelector<HTMLElement>(".langs-list");
  if (!box || !button || !list) return;
  const options = [...list.querySelectorAll<HTMLButtonElement>("button[data-locale]")];
  const selected = options.findIndex((option) => option.getAttribute("aria-checked") === "true");
  const set = (open: boolean) => {
    list.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) options[Math.max(selected, 0)]?.focus();
  };
  try {
    if (sessionStorage.getItem(FOCUS_LANGUAGE) === "1") button.focus();
    sessionStorage.removeItem(FOCUS_LANGUAGE);
  } catch {}
  button.addEventListener("click", () => set(list.hidden !== false));
  button.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    set(true);
  });
  document.addEventListener("mousedown", (event) => {
    if (!list.hidden && !box.contains(event.target as Node)) set(false);
  });
  options.forEach((option, index) => {
    option.addEventListener("click", () => {
      const locale = option.dataset.locale;
      set(false);
      if (index === selected || !isLocale(locale)) {
        button.focus();
        return;
      }
      document.cookie = localeCookie(locale, location.protocol === "https:");
      try {
        sessionStorage.setItem(FOCUS_LANGUAGE, "1");
      } catch {}
      location.assign(`${option.dataset.href}${location.search}${location.hash}`);
    });
    option.addEventListener("keydown", (event) => {
      const last = options.length - 1;
      const moves: Record<string, number> = { ArrowDown: index === last ? 0 : index + 1, ArrowUp: index === 0 ? last : index - 1, Home: 0, End: last };
      if (event.key === "Escape" || event.key === "Tab") {
        set(false);
        if (event.key === "Escape") {
          event.preventDefault();
          button.focus();
        }
        return;
      }
      if (!(event.key in moves)) return;
      event.preventDefault();
      options[moves[event.key]]?.focus();
    });
  });
}

trackScroll();
revealBands();
menu();
languages();

const COLUMNS = 7;

const MOVES: Record<string, (index: number, last: number) => number> = {
  ArrowUp: (index) => index - COLUMNS,
  ArrowDown: (index) => index + COLUMNS,
  ArrowLeft: (index) => (index % COLUMNS === 0 ? -1 : index - 1),
  ArrowRight: (index) => (index % COLUMNS === COLUMNS - 1 ? -1 : index + 1),
  Home: () => 0,
  End: (_, last) => last,
};

export function nearMap(group: HTMLElement) {
  const panel = group.closest(".home-panel");
  const pins = [...group.querySelectorAll<HTMLInputElement>("input")];
  const parts = ["place", "figure", "meaning"].map((name) => [name, panel?.querySelector(`[data-near-${name}]`)] as const);
  const show = (pin: HTMLInputElement) => {
    for (const [name, part] of parts) if (part) part.textContent = pin.dataset[name] ?? "";
    panel?.querySelector(".near-result")?.setAttribute("data-touched", "true");
  };
  group.addEventListener("change", (event) => show(event.target as HTMLInputElement));
  group.addEventListener("keydown", (event) => {
    const move = MOVES[event.key];
    if (!move) return;
    event.preventDefault();
    const pin = pins[move(pins.indexOf(event.target as HTMLInputElement), pins.length - 1)];
    if (!pin) return;
    pin.checked = true;
    pin.focus();
    show(pin);
  });
  group.dataset.ready = "true";
}

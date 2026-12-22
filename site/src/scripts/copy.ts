const COPIED_MS = 2000;

export function copyOnClick(button: HTMLButtonElement, text: () => string) {
  const label = button.querySelector("span");
  const idle = label?.textContent ?? "";
  let timer = 0;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text());
    } catch {
      return;
    }
    if (label) label.textContent = button.dataset.copied ?? idle;
    button.dataset.state = "copied";
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (label) label.textContent = idle;
      delete button.dataset.state;
    }, COPIED_MS);
  });
}

export function copyButtons() {
  for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-copy]")) copyOnClick(button, () => button.dataset.copy ?? "");
}

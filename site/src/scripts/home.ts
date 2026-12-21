import { animateDots } from "./dots";
import { tabs } from "./tabs";

const COPIED_MS = 2000;

function copyButtons() {
  for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-copy]")) {
    const label = button.querySelector("span");
    const idle = label?.textContent ?? "";
    let timer = 0;
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(button.dataset.copy ?? "");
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
}

document.querySelectorAll<HTMLElement>("[data-tabs]").forEach(tabs);
document.querySelectorAll<HTMLElement>(".home-hero, .final-call").forEach(animateDots);
copyButtons();

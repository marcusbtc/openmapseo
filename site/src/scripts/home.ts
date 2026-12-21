import { copyOnClick } from "./copy";
import { animateDots } from "./dots";
import { tabs } from "./tabs";

function copyButtons() {
  for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-copy]")) copyOnClick(button, () => button.dataset.copy ?? "");
}

document.querySelectorAll<HTMLElement>("[data-tabs]").forEach(tabs);
document.querySelectorAll<HTMLElement>(".home-hero, .final-call").forEach(animateDots);
copyButtons();

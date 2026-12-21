import { agentLinks } from "./agent-links";
import { copyOnClick } from "./copy";
import { animateDots } from "./dots";
import { nearMap } from "./near";
import { tabs } from "./tabs";

function copyButtons() {
  for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-copy]")) copyOnClick(button, () => button.dataset.copy ?? "");
}

document.querySelectorAll<HTMLElement>("[data-tabs]").forEach(tabs);
document.querySelectorAll<HTMLElement>("[data-near]").forEach(nearMap);
agentLinks();
document.querySelectorAll<HTMLElement>(".home-hero, .final-call").forEach(animateDots);
copyButtons();

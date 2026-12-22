import { agentLinks } from "./agent-links";
import { copyButtons } from "./copy";
import { animateDots } from "./dots";
import { nearMap } from "./near";
import { tabs } from "./tabs";

document.querySelectorAll<HTMLElement>("[data-tabs]").forEach(tabs);
document.querySelectorAll<HTMLElement>("[data-near]").forEach(nearMap);
agentLinks();
document.querySelectorAll<HTMLElement>(".home-hero, .final-call").forEach(animateDots);
copyButtons();

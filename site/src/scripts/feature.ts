import { copyButtons } from "./copy";
import { animateDots } from "./dots";
import { tabs } from "./tabs";

document.querySelectorAll<HTMLElement>("[data-tabs]").forEach(tabs);
document.querySelectorAll<HTMLElement>(".band-first, .final-call").forEach(animateDots);
copyButtons();

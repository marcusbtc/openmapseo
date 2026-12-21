import { copyOnClick } from "./copy";

for (const block of document.querySelectorAll<HTMLElement>(".code-block")) {
  const button = block.querySelector<HTMLButtonElement>(".code-copy");
  const code = block.querySelector("pre");
  if (!button || !code || !navigator.clipboard) continue;
  copyOnClick(button, () => code.textContent ?? "");
  button.hidden = false;
}

export function motionAllowed(): boolean {
  return matchMedia("(prefers-reduced-motion: no-preference)").matches;
}

export function finePointer(): boolean {
  return matchMedia("(hover: hover) and (pointer: fine)").matches;
}

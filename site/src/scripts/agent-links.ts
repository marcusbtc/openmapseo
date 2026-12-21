const PREFIX = "#agent-";

function show(hash: string) {
  if (!hash.startsWith(PREFIX)) return;
  document.getElementById(`agent-tab-${hash.slice(PREFIX.length)}`)?.click();
}

export function agentLinks() {
  for (const link of document.querySelectorAll<HTMLAnchorElement>(`a[href^="${PREFIX}"]`)) link.addEventListener("click", () => show(link.hash));
  window.addEventListener("hashchange", () => show(location.hash));
  if (!location.hash.startsWith(PREFIX)) return;
  show(location.hash);
  document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

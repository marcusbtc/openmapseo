export const CLIENTS_CHANGED = "openmapseo:clients-changed";

export function announceClientsChanged(): void {
  window.dispatchEvent(new Event(CLIENTS_CHANGED));
}

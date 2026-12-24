import { useSyncExternalStore } from "react";

const STORAGE_KEY = "app:menu-closed";
const CHANGE_EVENT = "openmapseo-menu-closed";
const NONE_CLOSED = "[]";

export function parseClosedSections(saved: string): string[] {
  try {
    const value: unknown = JSON.parse(saved);
    return Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function toggleClosedSection(closed: string[], id: string): string[] {
  return closed.includes(id) ? closed.filter((other) => other !== id) : [...closed, id];
}

let unsaved: string | null = null;

function readClosedSections(): string {
  if (unsaved !== null) return unsaved;
  try {
    return localStorage.getItem(STORAGE_KEY) ?? NONE_CLOSED;
  } catch {
    return NONE_CLOSED;
  }
}

function subscribe(notify: () => void) {
  window.addEventListener(CHANGE_EVENT, notify);
  return () => window.removeEventListener(CHANGE_EVENT, notify);
}

function toggle(id: string) {
  const next = JSON.stringify(toggleClosedSection(parseClosedSections(readClosedSections()), id));
  try {
    localStorage.setItem(STORAGE_KEY, next);
    unsaved = null;
  } catch {
    unsaved = next;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function useClosedSection(id: string): { closed: boolean; toggle: () => void } {
  const saved = useSyncExternalStore(subscribe, readClosedSections, () => NONE_CLOSED);
  return { closed: parseClosedSections(saved).includes(id), toggle: () => toggle(id) };
}

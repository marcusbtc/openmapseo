"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

export type ItemManualVista = { id: string; titulo: string; detalhe: string };

const EVENT = "openmapseo:saude-manual";

function read(storage: string): string {
  try {
    return window.localStorage.getItem(storage) ?? "[]";
  } catch {
    return "[]";
  }
}

function sign(notice: () => void): () => void {
  window.addEventListener("storage", notice);
  window.addEventListener(EVENT, notice);
  return () => {
    window.removeEventListener("storage", notice);
    window.removeEventListener(EVENT, notice);
  };
}

export function ChecklistManual({ items, storage }: { items: readonly ItemManualVista[]; storage: string }) {
  const raw = useSyncExternalStore(
    sign,
    () => read(storage),
    () => "[]",
  );
  const markedItems = useMemo<ReadonlySet<string>>(() => {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
    } catch {
      return new Set();
    }
  }, [raw]);

  const toggle = useCallback(
    (id: string) => {
      const next = new Set(markedItems);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem(storage, JSON.stringify([...next]));
      } catch {
      }
      window.dispatchEvent(new Event(EVENT));
    },
    [storage, markedItems],
  );

  return (
    <ul className="health-manual" data-health="manual">
      {items.map((item) => {
        const on = markedItems.has(item.id);
        return (
          <li key={item.id}>
            <button type="button" className="health-manual-line" aria-pressed={on} onClick={() => toggle(item.id)}>
              <span className="health-check" aria-hidden="true" data-on={on ? "" : undefined} />
              <span className="health-line-text">
                <strong>{item.titulo}</strong>
                <small>{item.detalhe}</small>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

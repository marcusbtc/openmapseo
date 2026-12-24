"use client";

import { useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

import { dragMeters, isCenterPin, pinKey, type PlanPreview } from "@/features/grid/plan/plan";

const MOVES: Record<string, readonly [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

const DRAG_MIN_PX = 4;

type Drag = { pointer: number; startX: number; startY: number; x: number; y: number };

export type CenterDrag = ReturnType<typeof useCenterDrag>;

export function usePinFocus(plan: PlanPreview, buttons: RefObject<Map<string, HTMLButtonElement>>) {
  const [focused, setFocused] = useState<string | null>(null);
  const reach = (plan.size - 1) / 2;
  const editable = plan.pins.filter((pin) => !isCenterPin(pin.row, pin.column));
  const roving = focused && editable.some((pin) => pinKey(pin.row, pin.column) === focused) ? focused : pinKey(editable[0]!.row, editable[0]!.column);

  function move(event: KeyboardEvent<HTMLButtonElement>, row: number, column: number) {
    const step = MOVES[event.key];
    if (!step) return;
    event.preventDefault();
    let nextRow = row + step[0];
    let nextColumn = column + step[1];
    if (isCenterPin(nextRow, nextColumn)) {
      nextRow += step[0];
      nextColumn += step[1];
    }
    if (Math.abs(nextRow) > reach || Math.abs(nextColumn) > reach) return;
    const key = pinKey(nextRow, nextColumn);
    setFocused(key);
    buttons.current.get(key)?.focus();
  }

  return { roving, setFocused, move };
}

export function useCenterDrag(plan: PlanPreview, map: RefObject<HTMLDivElement | null>, disabled: boolean, onCenterMove?: (north: number, east: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);

  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    if (disabled || !onCenterMove) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ pointer: event.pointerId, startX: event.clientX, startY: event.clientY, x: 0, y: 0 });
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    if (!drag || drag.pointer !== event.pointerId) return;
    setDrag({ ...drag, x: event.clientX - drag.startX, y: event.clientY - drag.startY });
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    if (!drag || drag.pointer !== event.pointerId) return;
    const x = event.clientX - drag.startX;
    const y = event.clientY - drag.startY;
    setDrag(null);
    const box = map.current?.getBoundingClientRect();
    if (!box || !onCenterMove || Math.hypot(x, y) < DRAG_MIN_PX) return;
    const { north, east } = dragMeters(plan, x, y, box.width, box.height);
    onCenterMove(north, east);
  }

  function nudgeCenter(event: KeyboardEvent<HTMLButtonElement>) {
    const step = MOVES[event.key];
    if (!step || !onCenterMove) return;
    event.preventDefault();
    const half = plan.spacing / 2;
    onCenterMove(-step[0] * half, step[1] * half);
  }

  return { drag, start: startDrag, move: moveDrag, end: endDrag, cancel: () => setDrag(null), nudge: nudgeCenter };
}

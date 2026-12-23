"use client";

import { useState } from "react";

export function useStart<T extends string>(start: T): [T, (value: T) => void] {
  const [kept, keep] = useState({ start, value: start });
  return [kept.start === start ? kept.value : start, (value) => keep({ start, value })];
}

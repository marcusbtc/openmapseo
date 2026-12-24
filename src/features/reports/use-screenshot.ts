"use client";

import { useEffect, useState } from "react";

import { MAX_SCREENSHOT_BYTES } from "./bug-options";

export type ScreenshotError = "screenshotSize" | "screenshotFormat";

export function firstImage(files: FileList | null | undefined): File | null {
  return [...(files ?? [])].find((file) => file.type.startsWith("image/")) ?? null;
}

export function useScreenshot() {
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState<ScreenshotError | null>(null);

  useEffect(() => {
    if (!shot) return;
    return () => URL.revokeObjectURL(shot.url);
  }, [shot]);

  function choose(file: File | null) {
    if (!file) return setError("screenshotFormat");
    if (file.size > MAX_SCREENSHOT_BYTES) return setError("screenshotSize");
    setError(null);
    setShot({ file, url: URL.createObjectURL(file) });
  }

  function remove() {
    setError(null);
    setShot(null);
  }

  return { shot, error, choose, remove };
}

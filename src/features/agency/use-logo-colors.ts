"use client";

import { useEffect, useState } from "react";

import { logoColors } from "./logo-colors";

const SIDE = 96;

async function readLogo(url: string): Promise<string[]> {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  await image.decode();
  const scale = SIDE / Math.max(image.naturalWidth, image.naturalHeight, 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) return [];
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return logoColors(context.getImageData(0, 0, canvas.width, canvas.height).data);
}

export function useLogoColors(url: string | null): string[] {
  const [found, setFound] = useState<{ url: string; colors: string[] } | null>(null);
  useEffect(() => {
    if (!url) return;
    let current = true;
    readLogo(url)
      .catch(() => [])
      .then((colors) => {
        if (current) setFound({ url, colors });
      });
    return () => {
      current = false;
    };
  }, [url]);
  return found && found.url === url ? found.colors : [];
}

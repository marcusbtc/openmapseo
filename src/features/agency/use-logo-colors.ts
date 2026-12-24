"use client";

import { useState } from "react";

import { logoColors } from "./logo-colors";

const SIDE = 96;

async function readColors(file: File): Promise<string[]> {
  const image = await createImageBitmap(file);
  const scale = SIDE / Math.max(image.width, image.height, 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return [];
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return logoColors(context.getImageData(0, 0, canvas.width, canvas.height).data);
}

export function useLogoColors() {
  const [colors, setColors] = useState<string[]>([]);
  const read = async (file: File): Promise<string[]> => {
    const found = await readColors(file).catch(() => []);
    setColors(found);
    return found;
  };
  return { colors, read, forget: () => setColors([]) };
}

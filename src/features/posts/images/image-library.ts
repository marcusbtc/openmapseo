import "server-only";

import { db } from "@/platform/db/db";

import type { ImageRecipe } from "./image-recipes";

const LIBRARY_PAGE = 24;

export type LibraryImage = { id: string; url: string; createdAt: string };

export async function saveToLibrary(accountId: string, profileId: string | null, url: string, recipe: ImageRecipe): Promise<void> {
  await db.postImage.create({ data: { accountId, profileId, url, recipe } });
}

export async function readLibrary(accountId: string, profileId: string | null): Promise<LibraryImage[]> {
  const rows = await db.postImage.findMany({ where: { accountId, profileId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: LIBRARY_PAGE, select: { id: true, url: true, createdAt: true } });
  return rows.map(({ createdAt, ...image }) => ({ ...image, createdAt: createdAt.toISOString() }));
}

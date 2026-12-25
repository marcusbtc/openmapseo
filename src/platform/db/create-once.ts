function isUniqueClash(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  return (error as { code?: unknown }).code === "P2002" || (error instanceof Error && error.message.includes("Unique constraint"));
}

export async function createOnce(create: () => Promise<unknown>): Promise<void> {
  try {
    await create();
  } catch (error) {
    if (!isUniqueClash(error)) throw error;
  }
}

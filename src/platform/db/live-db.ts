export async function healthResponse(query: () => Promise<unknown>, limitMs = 3000): Promise<Response> {
  let clock: ReturnType<typeof setTimeout> | undefined;
  const overflow = new Promise<never>((_, reject) => {
    clock = setTimeout(() => reject(new Error("tempo")), limitMs);
  });
  let ok = true;
  try {
    await Promise.race([query(), overflow]);
  } catch {
    ok = false;
  } finally {
    clearTimeout(clock);
  }
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}

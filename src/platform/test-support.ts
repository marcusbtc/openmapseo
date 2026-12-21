const LONGER_THAN_ANY_TEST_TIMEOUT = 10_000;

export function hangUntilAborted(signal: AbortSignal | null | undefined): Promise<Response> {
  return new Promise((_resolve, reject) => {
    const keepsEventLoopAlive = setTimeout(() => reject(new Error("the request was never aborted")), LONGER_THAN_ANY_TEST_TIMEOUT);
    signal?.addEventListener("abort", () => {
      clearTimeout(keepsEventLoopAlive);
      reject(signal.reason);
    });
  });
}

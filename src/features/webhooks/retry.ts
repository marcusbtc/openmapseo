export const MAX_ATTEMPTS = 6;
const DELAYS_MINUTES = [1, 5, 30, 120, 720];

export function nextAttempt(attempts: number, now: Date): Date | null {
  if (attempts >= MAX_ATTEMPTS) return null;
  const minutes = DELAYS_MINUTES[Math.max(0, attempts - 1)] ?? DELAYS_MINUTES[DELAYS_MINUTES.length - 1];
  return new Date(now.getTime() + minutes * 60_000);
}

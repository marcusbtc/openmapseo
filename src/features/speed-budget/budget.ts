export const SERVER_MS = 300;

export const HTML_KB: Record<string, number> = {
  "/app": 120,
  "/app/grid": 170,
  "/app/reviews": 90,
  "/app/insights": 80,
  "/app/competitors": 125,
  "/app/rankings": 100,
  "/app/health": 110,
  "/app/profile": 140,
  "/app/posts": 90,
  "/app/locations": 260,
};

export type Measured = { screen: string; status: number; kb: number; ms: number };

export function overBudget({ screen, status, kb, ms }: Measured): string[] {
  const limit = HTML_KB[screen]!;
  return [
    ...(status === 200 ? [] : [`${screen} answered ${status}`]),
    ...(kb > limit ? [`${screen} sends ${Math.round(kb)} KB of HTML, over its ${limit} KB`] : []),
    ...(ms > SERVER_MS ? [`${screen} takes ${Math.round(ms)} ms on the server, over the ${SERVER_MS} ms of every screen`] : []),
  ];
}

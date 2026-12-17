const GAP_MS = 1100;

let line: Promise<void> = Promise.resolve();
let lastStart = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function nominatimTurn(gapMs: number = GAP_MS): Promise<void> {
  const turn = line.then(async () => {
    const wait = lastStart + gapMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastStart = Date.now();
  });
  line = turn;
  return turn;
}

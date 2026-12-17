export type GridMetrics = {
  depth: number;
  missRank: number;
  total: number;
  found: number;
  inTop3: number;
  arp: number | null;
  atrp: number;
  solv: number;
};

const TOP = 3;

export function gridMetrics(points: ReadonlyArray<{ rank: number | null }>, depth: number): GridMetrics {
  const missRank = depth + 1;
  let found = 0;
  let foundSum = 0;
  let allSum = 0;
  let inTop3 = 0;
  for (const { rank } of points) {
    const ranked = rank !== null && Number.isFinite(rank) && rank >= 1 && rank <= depth;
    if (ranked) {
      found += 1;
      foundSum += rank;
      if (rank <= TOP) inTop3 += 1;
    }
    allSum += ranked ? rank : missRank;
  }
  const total = points.length;
  return {
    depth,
    missRank,
    total,
    found,
    inTop3,
    arp: found ? foundSum / found : null,
    atrp: total ? allSum / total : 0,
    solv: total ? Math.round((inTop3 / total) * 100) : 0,
  };
}

export function roundMetric<T extends number | null>(value: T): T {
  return (value === null ? null : Math.round(value * 100) / 100) as T;
}

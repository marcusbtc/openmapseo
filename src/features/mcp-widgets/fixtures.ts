import { gridMetrics } from "@/features/grid/metrics";
import { spacingFromKm } from "@/features/grid/lattice";
import { gridSummary, LEVEL_DEPTH, radiusKm, type GridLevel } from "@/features/grid/model";

export const HOSTILE_NAME = `<img src=x onerror="globalThis.hacked=1"> & Sons </script><script>globalThis.hacked=1</script>`;
export const HOSTILE_TEXT = `Great <b>pizza</b>!\n<iframe src="javascript:alert(1)"></iframe>\u202E{n} \${total} </main>`;

const CENTER = { latitude: 30.2672, longitude: -97.7431 };
const KM_PER_DEGREE = 111.32;

type GridOptions = { side?: number; spacingKm?: number; level?: GridLevel; gridCenter?: typeof CENTER | null; profileName?: string; keyword?: string };

export function gridAnswer(rankAt: (row: number, column: number) => number | null, { side = 7, spacingKm = 1, level = "standard", gridCenter = null, profileName = "Riverside Pizza", keyword = "pizza near me" }: GridOptions = {}) {
  const middle = (side - 1) / 2;
  const from = gridCenter ?? CENTER;
  const points = Array.from({ length: side * side }, (_, index) => {
    const row = Math.floor(index / side);
    const column = index % side;
    const latitude = from.latitude + ((middle - row) * spacingKm) / KM_PER_DEGREE;
    const longitude = from.longitude + ((column - middle) * spacingKm) / (KM_PER_DEGREE * Math.cos((from.latitude * Math.PI) / 180));
    return { row, column, latitude, longitude, rank: rankAt(row, column) };
  });
  const summary = gridSummary(points, side);
  const metrics = gridMetrics(points, LEVEL_DEPTH[level]);
  return {
    id: "grid-1",
    profileId: "profile-1",
    profileName,
    keyword,
    size: side,
    radiusKm: radiusKm(points, side, spacingFromKm(spacingKm)!),
    level,
    center: CENTER,
    gridCenter,
    credits: 17,
    readAt: "2026-12-21T15:00:00.000Z",
    average: summary.media,
    nearbyAverage: summary.nearbyAverage,
    inTop3: summary.noTopo3,
    total: summary.total,
    top3Percent: summary.top3Percent,
    depth: metrics.depth,
    arp: metrics.arp,
    atrp: metrics.atrp,
    solv: metrics.solv,
    pins: null,
    spacingKm,
    points,
    competitors: [],
  };
}

const PLACE = { site: null, phone: null, mapsLink: null, ...CENTER };

export const competitorsRead = {
  term: "Pizza restaurant",
  city: "Austin",
  searched: 20,
  you: { name: "Riverside Pizza", rank: 2, rating: 4.6, reviewCount: 1312, hasSite: true, ...CENTER },
  competitors: [
    { ...PLACE, placeId: "a", name: "Corner Slice", address: "12 Main St", category: "Pizza restaurant", rating: 4.8, reviewCount: 2210, rank: 1 },
    { ...PLACE, placeId: "b", name: HOSTILE_NAME, address: HOSTILE_TEXT, category: null, rating: null, reviewCount: null, rank: 3 },
  ],
};

export const reviewAnswer = {
  id: "review-1",
  author: "Dana",
  stars: 4,
  text: "Good crust, slow service.",
  createdAt: "2026-12-20T10:00:00.000Z",
  replyOnGoogle: null as string | null,
  signal: "seen",
  phase: "awaiting_approval",
  draft: "Thank you, Dana. We added a second oven." as string | null,
  publishedAt: null as string | null,
  canPublish: false,
  automaticReply: null,
  profile: null as { id: string; name: string } | null,
  error: null as { code: string; text: string | null } | null,
};

export const postAnswer = {
  id: "post-1",
  kind: "offer",
  title: "Two for one on Tuesdays",
  text: "Bring a friend.\nThe second pizza is on us.",
  day: "2026-12-29",
  cta: { kind: "order", url: "https://order.example.com/tuesday" as string | null },
  imageUrl: "https://lh3.googleusercontent.com/p/oven" as string | null,
  phase: "approved",
  approvedAt: "2026-12-21T12:00:00.000Z",
  published: false,
  publishedAt: null as string | null,
  googlePostName: null,
  status: "scheduled",
  schedule: { publishAt: "2026-12-29T15:00:00.000Z", day: "2026-12-29", time: "09:00", timeZone: "America/Chicago", attempts: 0, nextAttemptAt: "2026-12-29T15:00:00.000Z", error: null as { code: string; text: string | null } | null } as Record<string, unknown> | null,
};

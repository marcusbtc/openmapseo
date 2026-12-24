import { bandOf, type Band } from "./board";
import type { Backlink } from "./read";

export const RINGS: Record<Band, number> = { strong: 0.42, medium: 0.68, weak: 0.9 };
export const NAMED = 6;

const STAGE = { width: 800, height: 440 };
const NAMED_ANGLES = [-32, 148, 28, -152, 90, -90];
const NAME_BOX = { x: 112, y: 26 };
const CENTER_RADIUS = 48;
const DOT_GAPS = [22, 14, 7];
const GOLDEN_ANGLE = 137.5;
const TURN = 11.3;
const MAX_TURNS = 64;
const DRIFT = [0, 0.05, -0.05, 0.08, -0.08];

export type OrbitSite = { link: Backlink; band: Band; x: number; y: number };

type Point = { x: number; y: number };

function at(angle: number, radius: number): Point {
  const radians = (angle * Math.PI) / 180;
  return { x: 50 + 50 * radius * Math.cos(radians), y: 50 + 50 * radius * Math.sin(radians) };
}

function gap(a: Point, b: Point): Point {
  return { x: ((a.x - b.x) / 100) * STAGE.width, y: ((a.y - b.y) / 100) * STAGE.height };
}

function isFree(point: Point, named: readonly Point[], dots: readonly Point[], dotGap: number): boolean {
  const center = gap(point, { x: 50, y: 50 });
  if (Math.hypot(center.x, center.y) < CENTER_RADIUS) return false;
  const underName = named.some((name) => {
    const distance = gap(point, name);
    return Math.abs(distance.x) < NAME_BOX.x && Math.abs(distance.y) < NAME_BOX.y;
  });
  return !underName && dots.every((dot) => {
    const distance = gap(point, dot);
    return Math.hypot(distance.x, distance.y) >= dotGap;
  });
}

export function placeSites(links: readonly Backlink[]): { named: OrbitSite[]; dots: OrbitSite[] } {
  const named = links.slice(0, NAMED).map((link, index): OrbitSite => {
    const band = bandOf(link.strength);
    return { link, band, ...at(NAMED_ANGLES[index]!, RINGS[band]) };
  });
  const dots: OrbitSite[] = [];
  links.slice(NAMED).forEach((link, index) => {
    const band = bandOf(link.strength);
    const tries = Array.from({ length: MAX_TURNS }, (_, turn) => at(index * GOLDEN_ANGLE + turn * TURN, RINGS[band] + DRIFT[(index + turn) % DRIFT.length]!));
    const spot = DOT_GAPS.flatMap((dotGap) => tries.find((point) => isFree(point, named, dots, dotGap)) ?? [])[0] ?? tries[0]!;
    dots.push({ link, band, ...spot });
  });
  return { named, dots };
}

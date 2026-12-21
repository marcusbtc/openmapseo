const STEP = 13;
const RADIUS = 3.4;

type DotKind = "ring" | "soft" | "solid";

export type Dot = { x: number; y: number; kind: DotKind };

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function bandStrength(x: number, y: number, width: number, height: number, rise: boolean): number {
  const progress = x / width;
  const center = rise ? height * (0.85 - progress * 0.7) : height * (0.15 + progress * 0.7);
  const spread = height * 0.2;
  return 1 - Math.abs(y - center) / spread;
}

export function dotBand(width: number, height: number, seed: number, rise = false): Dot[] {
  const next = seeded(seed);
  const dots: Dot[] = [];
  for (let row = 0; row * STEP < height; row++) {
    for (let col = 0; col * STEP < width; col++) {
      const x = col * STEP + STEP / 2;
      const y = row * STEP + STEP / 2;
      const strength = bandStrength(x, y, width, height, rise);
      if (strength <= 0) continue;
      const roll = next();
      if (roll > strength * 0.95) continue;
      const kind: DotKind = roll < strength * 0.14 ? "solid" : roll < strength * 0.42 ? "soft" : "ring";
      dots.push({ x, y, kind });
    }
  }
  return dots;
}

export function DotField({
  width = 300,
  height = 460,
  seed = 7,
  rise = false,
  className,
}: {
  width?: number;
  height?: number;
  seed?: number;
  rise?: boolean;
  className?: string;
}) {
  const dots = dotBand(width, height, seed, rise);
  return (
    <svg className={className ? `dot-field ${className}` : "dot-field"} viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true" focusable="false">
      {dots.map((dot) => (
        <circle key={`${dot.x}-${dot.y}`} cx={dot.x} cy={dot.y} r={RADIUS} data-kind={dot.kind} />
      ))}
    </svg>
  );
}

export function DotPair({ seed = 7, width = 300, height = 460 }: { seed?: number; width?: number; height?: number }) {
  return (
    <span className="dot-layer" aria-hidden="true">
      <DotField className="dot-field-left" seed={seed} width={width} height={height} />
      <DotField className="dot-field-right" seed={seed * 3 + 1} width={width} height={height} rise />
    </span>
  );
}

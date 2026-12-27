import type { ArrivedPoint } from "./scan";

export type PointStream = { points: ReadableStream<ArrivedPoint>; push: (point: ArrivedPoint) => void; end: () => void };

export function pointStream(): PointStream {
  let open: ReadableStreamDefaultController<ArrivedPoint> | null = null;
  const points = new ReadableStream<ArrivedPoint>({
    start(controller) {
      open = controller;
    },
    cancel() {
      open = null;
    },
  });
  return {
    points,
    push: (point) => open?.enqueue(point),
    end() {
      open?.close();
      open = null;
    },
  };
}

export async function readPoints(points: ReadableStream<ArrivedPoint>, onPoint: (point: ArrivedPoint) => void): Promise<void> {
  const reader = points.getReader();
  for (let next = await reader.read(); !next.done; next = await reader.read()) onPoint(next.value);
}

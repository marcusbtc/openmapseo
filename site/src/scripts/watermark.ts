import { motionAllowed } from "./motion";

const PITCH = 9;
const SOLID_SHARE = 0.62;
const LENS_RADIUS = 64;
const FOLLOW = 0.18;
const GROW = 0.15;
const SETTLED = 0.3;

type Cell = { x: number; y: number; solid: boolean };

function hash(x: number, y: number): number {
  const value = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function sampleCells(text: string, width: number, height: number, family: string): Cell[] {
  const sample = document.createElement("canvas");
  sample.width = width;
  sample.height = height;
  const context = sample.getContext("2d", { willReadFrequently: true });
  if (!context) return [];
  let size = height * 0.92;
  context.font = `600 ${size}px ${family}`;
  size *= Math.min(1, (width * 0.98) / context.measureText(text).width);
  context.font = `600 ${size}px ${family}`;
  context.textBaseline = "alphabetic";
  const metrics = context.measureText(text);
  context.fillText(text, (width - metrics.width) / 2, (height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2);
  const pixels = context.getImageData(0, 0, width, height).data;
  const cells: Cell[] = [];
  for (let y = PITCH / 2; y < height; y += PITCH) {
    for (let x = PITCH / 2; x < width; x += PITCH) {
      if (pixels[(Math.floor(y) * width + Math.floor(x)) * 4 + 3] > 128) cells.push({ x, y, solid: hash(x, y) < SOLID_SHARE });
    }
  }
  return cells;
}

export function watermark(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const style = getComputedStyle(canvas);
  const colors = { solid: style.getPropertyValue("--mark-solid"), ring: style.getPropertyValue("--mark-ring"), lens: style.getPropertyValue("--mark-lens") };
  let cells: Cell[] = [];
  const lens = { x: 0, y: 0, r: 0 };
  const target = { x: 0, y: 0, r: 0 };
  let frame = 0;

  const draw = () => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const cell of cells) {
      const inside = lens.r > 1 && Math.hypot(cell.x - lens.x, cell.y - lens.y) < lens.r;
      const solid = inside ? !cell.solid : cell.solid;
      context.beginPath();
      context.arc(cell.x, cell.y, solid ? 3.2 : 2.8, 0, Math.PI * 2);
      if (solid) {
        context.fillStyle = inside ? colors.lens : colors.solid;
        context.fill();
      } else {
        context.strokeStyle = inside ? colors.lens : colors.ring;
        context.lineWidth = 1;
        context.stroke();
      }
    }
  };

  const build = () => {
    const ratio = devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    cells = sampleCells(canvas.dataset.watermark ?? "", width, height, style.fontFamily);
    draw();
  };

  const step = () => {
    lens.x += (target.x - lens.x) * FOLLOW;
    lens.y += (target.y - lens.y) * FOLLOW;
    lens.r += (target.r - lens.r) * GROW;
    draw();
    const moving = Math.abs(target.x - lens.x) + Math.abs(target.y - lens.y) + Math.abs(target.r - lens.r) > SETTLED;
    frame = moving ? requestAnimationFrame(step) : 0;
  };

  void document.fonts.ready.then(build);
  new ResizeObserver(() => build()).observe(canvas);
  if (!motionAllowed()) return;
  const host = canvas.parentElement ?? canvas;
  host.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const box = canvas.getBoundingClientRect();
    target.x = event.clientX - box.left;
    target.y = event.clientY - box.top;
    target.r = event.clientY >= box.top - LENS_RADIUS && event.clientY <= box.bottom + LENS_RADIUS ? LENS_RADIUS : 0;
    if (lens.r < 1) Object.assign(lens, { x: target.x, y: target.y });
    if (!frame) frame = requestAnimationFrame(step);
  });
  host.addEventListener("pointerleave", () => {
    target.r = 0;
    if (!frame) frame = requestAnimationFrame(step);
  });
}

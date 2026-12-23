import { BASE, color, HEIGHT, MARGIN, UTIL, wrap } from "@/features/reports/pdf-kit";

import { literal, printable } from "./pdf-text";

type TextStyle = { size: number; hex?: string; bold?: boolean; leading?: number };

const INK = "#1f2a33";
const TOP = HEIGHT - 52;
const CURVE = 0.5523;

function arcPath(x: number, y: number, radius: number, from: number, to: number): string {
  const steps = Math.max(1, Math.ceil(Math.abs(to - from) / 90));
  const turn = ((to - from) / steps) * (Math.PI / 180);
  const pull = (4 / 3) * Math.tan(turn / 4);
  const at = (angle: number) => ({ x: x + radius * Math.sin(angle), y: y + radius * Math.cos(angle), dx: Math.cos(angle), dy: -Math.sin(angle) });
  let angle = from * (Math.PI / 180);
  const first = at(angle);
  const parts = [`${first.x.toFixed(2)} ${first.y.toFixed(2)} m`];
  for (let step = 0; step < steps; step += 1) {
    const a = at(angle);
    angle += turn;
    const b = at(angle);
    const points = [a.x + pull * radius * a.dx, a.y + pull * radius * a.dy, b.x - pull * radius * b.dx, b.y - pull * radius * b.dy, b.x, b.y];
    parts.push(`${points.map((point) => point.toFixed(2)).join(" ")} c`);
  }
  return parts.join("\n");
}

export function pdfSheet() {
  const pages: string[] = [];
  let commands: string[] = [];
  let y = TOP;

  const turnPage = () => {
    pages.push(commands.join("\n"));
    commands = [];
    y = TOP;
  };

  const sheet = {
    get y() {
      return y;
    },
    room(height: number) {
      if (y - height < BASE && commands.length > 0) turnPage();
    },
    space(height: number) {
      y -= height;
    },
    put(text: string, x: number, at: number, { size, hex = INK, bold = false }: TextStyle) {
      commands.push(`${color(hex)} rg\nBT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(2)} ${at.toFixed(2)} Td ${literal(printable(text))} Tj ET`);
    },
    lines(text: string, style: TextStyle, width = UTIL): string[] {
      return wrap(printable(text), style.size, width);
    },
    text(text: string, style: TextStyle, width = UTIL, x = MARGIN) {
      const leading = style.leading ?? style.size * 1.4;
      for (const row of sheet.lines(text, style, width)) {
        sheet.room(leading);
        y -= leading;
        sheet.put(row, x, y, style);
      }
    },
    box(x: number, at: number, width: number, height: number, hex: string) {
      commands.push(`${color(hex)} rg\n${x.toFixed(2)} ${at.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f`);
    },
    line(x: number, at: number, width: number, hex: string, dash = "[] 0") {
      commands.push(`${color(hex)} RG\n0.6 w ${dash} d\n${x.toFixed(2)} ${at.toFixed(2)} m ${(x + width).toFixed(2)} ${at.toFixed(2)} l S\n[] 0 d`);
    },
    dot(x: number, at: number, radius: number, hex: string) {
      const c = radius * CURVE;
      const n = (value: number) => value.toFixed(2);
      commands.push(
        [
          `${color(hex)} rg`,
          `${n(x + radius)} ${n(at)} m`,
          `${n(x + radius)} ${n(at + c)} ${n(x + c)} ${n(at + radius)} ${n(x)} ${n(at + radius)} c`,
          `${n(x - c)} ${n(at + radius)} ${n(x - radius)} ${n(at + c)} ${n(x - radius)} ${n(at)} c`,
          `${n(x - radius)} ${n(at - c)} ${n(x - c)} ${n(at - radius)} ${n(x)} ${n(at - radius)} c`,
          `${n(x + c)} ${n(at - radius)} ${n(x + radius)} ${n(at - c)} ${n(x + radius)} ${n(at)} c f`,
        ].join("\n"),
      );
    },
    arc(x: number, at: number, radius: number, from: number, to: number, width: number, hex: string) {
      commands.push(`${color(hex)} RG\n${width} w\n${arcPath(x, at, radius, from, to)} S`);
    },
    finish(): string[] {
      if (commands.length > 0) turnPage();
      return pages;
    },
  };
  return sheet;
}

export type PdfSheet = ReturnType<typeof pdfSheet>;

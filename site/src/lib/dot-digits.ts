const GLYPHS: Record<string, readonly string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
};

const COLUMNS = 5;
const ROWS = 7;
const GAP = 1;

export type DotCell = { x: number; y: number; lit: boolean };

export function dotDigits(text: string): { cells: DotCell[]; columns: number; rows: number } {
  const glyphs = [...text].map((character) => GLYPHS[character]).filter((glyph) => glyph !== undefined);
  const cells = glyphs.flatMap((glyph, index) =>
    glyph.flatMap((row, y) => [...row].map((bit, x) => ({ x: index * (COLUMNS + GAP) + x, y, lit: bit === "1" }))),
  );
  return { cells, columns: Math.max(glyphs.length * (COLUMNS + GAP) - GAP, 0), rows: ROWS };
}

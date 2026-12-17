type Rgb = { r: number; g: number; b: number };

const MIN_CONTRAST_AA = 4.5;

export function hexParaRgb(hex: string | null | undefined): Rgb | null {
  if (!hex) return null;
  const value = hex.trim().replace(/^#/, "");
  const full =
    value.length === 3
      ? value
          .split("")
          .map((c) => c + c)
          .join("")
      : value;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  return {
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
  };
}

function rgbParaHex({ r, g, b }: Rgb) {
  const part = (n: number) =>
    Math.round(Math.min(255, Math.max(0, n)))
      .toString(16)
      .padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`.toUpperCase();
}

function luminancia({ r, g, b }: Rgb) {
  const canal = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

function rgbContrast(a: Rgb, b: Rgb) {
  const la = luminancia(a);
  const lb = luminancia(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function contrast(colorA: string, colorB: string): number {
  const a = hexParaRgb(colorA);
  const b = hexParaRgb(colorB);
  if (!a || !b) return 1;
  return rgbContrast(a, b);
}

function rgbParaHsl({ r, g, b }: Rgb) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h / 6, s, l };
}

function hslParaRgb({ h, s, l }: { h: number; s: number; l: number }): Rgb {
  if (s === 0) return { r: l * 255, g: l * 255, b: l * 255 };
  const hue = (p: number, q: number, t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: hue(p, q, h + 1 / 3) * 255,
    g: hue(p, q, h) * 255,
    b: hue(p, q, h - 1 / 3) * 255,
  };
}

export type AccessibleColor = {
  cor: string;
  texto: string;
  contrast: number;
  adjusted: boolean;
};

export function accessibleColor(
  color: string | null | undefined,
  background: string,
  options: {
    fallback: string;
    minimum?: number;
    lightText?: string;
    darkText?: string;
  },
): AccessibleColor {
  const minimum = options.minimum ?? MIN_CONTRAST_AA;
  const lightText = options.lightText ?? "#FFFFFF";
  const darkText = options.darkText ?? "#111111";
  const backgroundRgb = hexParaRgb(background) ?? { r: 255, g: 255, b: 255 };
  const original = hexParaRgb(color) ?? hexParaRgb(options.fallback)!;

  let current = original;
  let adjusted = false;

  if (rgbContrast(current, backgroundRgb) < minimum) {
    adjusted = true;
    const hsl = rgbParaHsl(original);
    const darken = luminancia(backgroundRgb) > 0.18;
    let l = hsl.l;
    for (let i = 0; i < 100; i += 1) {
      l = darken ? l - 0.01 : l + 0.01;
      if (l <= 0 || l >= 1) {
        l = Math.min(1, Math.max(0, l));
      }
      current = hslParaRgb({ ...hsl, l });
      if (rgbContrast(current, backgroundRgb) >= minimum || l === 0 || l === 1) break;
    }
  }

  const light = hexParaRgb(lightText)!;
  const dark = hexParaRgb(darkText)!;
  const text =
    rgbContrast(current, light) >= rgbContrast(current, dark)
      ? lightText
      : darkText;

  return {
    cor: rgbParaHex(current),
    texto: text,
    contrast: Math.round(rgbContrast(current, backgroundRgb) * 100) / 100,
    adjusted,
  };
}

export type Declaration = { property: string; value: string; line: number };

export function declarations(css: string): Declaration[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const found: Declaration[] = [];
  const lineAt = (index: number) => text.slice(0, index).split("\n").length;
  const closing = (open: number) => {
    let depth = 0;
    for (let i = open; i < text.length; i += 1) {
      if (text[i] === "{") depth += 1;
      else if (text[i] === "}" && --depth === 0) return i;
    }
    return text.length;
  };
  const scan = (start: number, end: number, insideRule: boolean) => {
    let segment = start;
    let parens = 0;
    for (let i = start; i < end; i += 1) {
      const c = text[i];
      if (c === "(") parens += 1;
      else if (c === ")") parens -= 1;
      else if (c === "{" && parens === 0) {
        const prelude = text.slice(segment, i).trim();
        const close = closing(i);
        if (!/^@(-\w+-)?keyframes\b/i.test(prelude)) scan(i + 1, close, !prelude.startsWith("@") || insideRule);
        i = close;
        segment = i + 1;
      } else if ((c === ";" || c === "}") && parens === 0) {
        if (insideRule) record(segment, i);
        segment = i + 1;
      }
    }
    if (insideRule && segment < end) record(segment, end);
  };
  const record = (from: number, to: number) => {
    const raw = text.slice(from, to);
    const colon = raw.indexOf(":");
    if (colon < 0) return;
    const property = raw.slice(0, colon).trim();
    if (!/^-?[a-zA-Z][\w-]*$/.test(property)) return;
    found.push({ property, value: raw.slice(colon + 1).trim().replace(/\s+/g, " "), line: lineAt(from + raw.length - raw.trimStart().length) });
  };
  scan(0, text.length, false);
  return found;
}

const BROWSERS: ReadonlyArray<readonly [name: string, version: RegExp]> = [
  ["Edge", /\bEdg(?:e|A|iOS)?\/(\d+)/],
  ["Opera", /\bOPR\/(\d+)/],
  ["Samsung Internet", /\bSamsungBrowser\/(\d+)/],
  ["Firefox", /\b(?:Firefox|FxiOS)\/(\d+)/],
  ["Chrome", /\b(?:Chrome|CriOS)\/(\d+)/],
  ["Safari", /\bVersion\/(\d+)[\d.]* (?:Mobile\/\w+ )?Safari\//],
];

const SYSTEMS: ReadonlyArray<readonly [name: string, mark: RegExp]> = [
  ["iPhone", /iPhone/],
  ["iPad", /iPad/],
  ["Android", /Android/],
  ["Windows", /Windows/],
  ["macOS", /Macintosh/],
  ["ChromeOS", /CrOS/],
  ["Linux", /Linux/],
];

const LONGEST_UNKNOWN = 60;

export function browserName(userAgent: string | null): string | null {
  if (!userAgent?.trim()) return null;
  for (const [name, version] of BROWSERS) {
    const found = version.exec(userAgent);
    if (!found) continue;
    const system = SYSTEMS.find(([, mark]) => mark.test(userAgent))?.[0];
    return [`${name} ${found[1]}`, system].filter(Boolean).join(", ");
  }
  return userAgent.trim().slice(0, LONGEST_UNKNOWN);
}

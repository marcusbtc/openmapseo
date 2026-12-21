export const CRAWLER_AGENT = "OpenMapSEO-Crawler";

type Rule = { allow: boolean; pattern: string };
type Group = { agents: string[]; rules: Rule[] };

export type RobotsRules = { allowed: (path: string) => boolean; delaySeconds: number | null };

function groups(text: string): Array<Group & { delay: number | null }> {
  const out: Array<Group & { delay: number | null }> = [];
  let current: (Group & { delay: number | null }) | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const match = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!match) continue;
    const key = match[1]!.toLowerCase();
    const value = match[2]!.trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [], delay: null };
        out.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === "allow" || key === "disallow") {
      if (value || key === "allow") current.rules.push({ allow: key === "allow", pattern: value });
      else current.rules.push({ allow: true, pattern: "" });
    }
    if (key === "crawl-delay" && /^\d+(\.\d+)?$/.test(value)) current.delay = Number(value);
  }
  return out;
}

function matches(pattern: string, path: string): boolean {
  if (!pattern) return false;
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = new RegExp(`^${body.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}${anchored ? "$" : ""}`);
  return regex.test(path);
}

export function parseRobots(text: string | null, agent = CRAWLER_AGENT): RobotsRules {
  if (!text) return { allowed: () => true, delaySeconds: null };
  const all = groups(text);
  const name = agent.toLowerCase();
  const own = all.filter((g) => g.agents.some((a) => a !== "*" && name.includes(a)));
  const chosen = own.length ? own : all.filter((g) => g.agents.includes("*"));
  const rules = chosen.flatMap((g) => g.rules);
  const delay = chosen.map((g) => g.delay).find((d) => d !== null) ?? null;
  return {
    delaySeconds: delay,
    allowed(path: string) {
      let best: Rule | null = null;
      for (const rule of rules) {
        if (!matches(rule.pattern, path)) continue;
        if (!best || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.allow)) best = rule;
      }
      return best ? best.allow : true;
    },
  };
}

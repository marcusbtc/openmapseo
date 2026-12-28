import files from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";

import sharp from "sharp";

import { whileTableRefuses, type Writes } from "@/platform/credits/test-ledger";

export type Business = { accountId: string; profileId: string };
export type Ask = () => Promise<boolean>;
export type Save = { name: string; refuses: <T>(run: () => Promise<T>) => Promise<T> };
export type PaidFeature = { price: number; saves: readonly Save[]; ready: (business: Business, key: string) => Promise<Ask> };

export const RIVAL = "ChIJ-rival-bakery";
export const AUSTIN = { latitude: 30.27, longitude: -97.74 };

const ITEMS = [
  { type: "maps_search", title: "Bella Bakery", place_id: "ChIJ-bella-bakery", ...AUSTIN, category: "Bakery" },
  { type: "maps_search", title: "Rival Bakery", place_id: RIVAL, url: "https://rival.example", category: "Bakery", rating: { value: 4.6, votes_count: 90 } },
  { type: "organic", rank_group: 1, title: "Bella Bakery", domain: "bella.example", url: "https://bella.example/" },
  { type: "ai_overview", markdown: "Bella Bakery is a good bakery in Austin." },
  { type: "related_searches", items: ["sourdough starter"] },
  { review_text: "Kind staff", rating: { value: 5 } },
  { keyword_data: { keyword: "bakery near me", keyword_info: { search_volume: 900 } }, first_domain_serp_element: { rank_group: 3 } },
];
const QUEUE_PAUSE_MS = 10_000;
const LATE_MS = 120;

const answer = (task: object) => Response.json({ status_code: 20000, cost: 0, tasks: [{ id: "task-1", cost: 0, ...task }] });
const photo = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#c08040" } }).png().toBuffer();
const waitFor = globalThis.setTimeout;

let online = true;
let stopped: (() => void) | null = null;
let answersLate = 0;
let aiText = "";
let ideas = 0;

process.env.ANTHROPIC_API_KEY = "key-of-this-test";
process.env.GEMINI_API_KEY = "key-of-this-test";
process.env.OAUTH_BASE_URL = "https://app.example.test";
globalThis.setTimeout = Object.assign((run: () => void, ms?: number) => waitFor(run, ms === QUEUE_PAUSE_MS ? 0 : ms), waitFor) as typeof setTimeout;

function keywordNumbers(url: string, body: string): Response {
  const [task] = JSON.parse(body) as [{ keywords: string[] }];
  const found = url.includes("keywords_for_keywords") ? Array.from({ length: 30 }, () => `${task.keywords[0]} number ${(ideas += 1)}`) : task.keywords;
  return answer({ status_code: 20000, result: found.map((keyword) => ({ keyword, search_volume: 100, competition: "LOW", cpc: 1, monthly_searches: null })) });
}

async function unlessTheServerStops(): Promise<void> {
  if (!stopped) return;
  stopped();
  await new Promise(() => {});
}

globalThis.fetch = async (address, init) => {
  const url = String(address);
  if (url.includes("nominatim")) return Response.json([{ lat: String(AUSTIN.latitude), lon: String(AUSTIN.longitude) }]);
  await unlessTheServerStops();
  if (!online) return new Response("down", { status: 500 });
  if (answersLate > 0) {
    answersLate -= 1;
    await new Promise((resolve) => waitFor(resolve, LATE_MS));
  }
  if (url.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: aiText }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  if (url.includes("generativelanguage")) return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: photo.toString("base64") } }] }, finishReason: "STOP" }] });
  if (url.includes("google_ads")) return keywordNumbers(url, String(init?.body));
  if (url.endsWith("task_post")) return answer({ status_code: 20100 });
  return answer({ status_code: 20000, result: [{ total_count: ITEMS.length, items: ITEMS }] });
};

export function aiAnswers(text: string): void {
  aiText = text;
}

export async function sendMail(): Promise<void> {
  await unlessTheServerStops();
  if (!online) throw new Error("the mail server is down");
}

export async function serverStopsDuring(run: () => Promise<unknown>): Promise<boolean> {
  const waitedForAnAnswer = new Promise<boolean>((resolve) => {
    stopped = () => resolve(true);
    void run().finally(() => resolve(false));
  });
  return waitedForAnAnswer.finally(() => (stopped = null));
}

export async function whileProvidersAreDown<T>(run: () => Promise<T>): Promise<T> {
  online = false;
  try {
    return await run();
  } finally {
    online = true;
  }
}

export async function whileTheFirstAnswerIsLate<T>(run: () => Promise<T>): Promise<T> {
  answersLate = 1;
  try {
    return await run();
  } finally {
    answersLate = 0;
  }
}

export const table = (name: string, writes?: Writes): Save => ({
  name: [name, ...(writes?.on ?? []), writes?.when].filter(Boolean).join(" "),
  refuses: (run) => whileTableRefuses(name, run, writes),
});

export const accountFiles: Save = {
  name: "the files of the account",
  async refuses(run) {
    const rename = files.rename;
    files.rename = () => Promise.reject(new Error("the disk is full"));
    syncBuiltinESMExports();
    try {
      return await run();
    } finally {
      files.rename = rename;
      syncBuiltinESMExports();
    }
  },
};

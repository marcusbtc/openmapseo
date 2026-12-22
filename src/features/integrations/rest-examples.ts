import { regularPrice } from "@/features/gbp/prices";

import type { SampleWords } from "./samples";

export type RestExample = { id: "grid" | "health" | "reviews" | "post"; action: string; method: "GET" | "POST"; path: string; query?: Record<string, string>; body?: Record<string, unknown>; response: Record<string, unknown> };

const GRID_PINS = 49;

export function restExamples(words: SampleWords): RestExample[] {
  return [
    {
      id: "grid",
      action: "run_grid",
      method: "POST",
      path: "/grids",
      body: { keyword: words.keyword, size: 7, level: "standard", idempotency_key: "zap-2026-12-18-grid" },
      response: { id: "cmgrid0sample0000000000001", creditsCharged: Number(regularPrice("gradePonto", GRID_PINS)), repeated: false },
    },
    {
      id: "health",
      action: "run_health",
      method: "POST",
      path: "/health",
      body: { idempotency_key: "n8n-health-2026-w51" },
      response: { score: 82, creditsCharged: Number(regularPrice("saude")), repeated: false },
    },
    {
      id: "reviews",
      action: "list_reviews",
      method: "GET",
      path: "/reviews",
      query: { all_profiles: "true", replied: "false", since: "2026-12-11", limit: "20" },
      response: {
        total: 1,
        reviews: [
          {
            id: "AbFvOqm3sample",
            author: words.author,
            stars: 5,
            text: words.review,
            createdAt: "2026-12-17T15:20:00.000Z",
            replyOnGoogle: null,
            signal: "new",
            phase: "no_draft",
            draft: null,
            publishedAt: null,
            canPublish: false,
            profile: { id: "cmprofile0sample0000000001", name: words.business },
            error: null,
            automaticReply: null,
          },
        ],
      },
    },
    {
      id: "post",
      action: "create_post_draft",
      method: "POST",
      path: "/posts",
      body: { title: words.postTitle, text: words.postText, day: "2027-01-15", idempotency_key: "make-post-2027-01-15" },
      response: {
        id: "post-2027-01-15-a1b2",
        kind: "update",
        title: words.postTitle,
        text: words.postText,
        day: "2027-01-15",
        cta: { kind: "none", url: null },
        imageUrl: null,
        phase: "draft",
        approvedAt: null,
        published: false,
        publishedAt: null,
        googlePostName: null,
        status: "draft",
        schedule: null,
      },
    },
  ];
}

function urlOf(base: string, example: RestExample): string {
  const query = example.query ? `?${new URLSearchParams(example.query).toString()}` : "";
  return `${base}${example.path}${query}`;
}

export function exampleRequest(base: string, example: RestExample): string {
  const lines = [`curl ${example.method === "POST" ? "-X POST " : ""}"${urlOf(base, example)}" \\`, `  -H "Authorization: Bearer $OMS_KEY"`];
  if (example.body) {
    lines[lines.length - 1] += " \\";
    lines.push(`  -H "Content-Type: application/json" \\`, `  -d '${JSON.stringify(example.body)}'`);
  }
  return lines.join("\n");
}

export function exampleResponse(example: RestExample): string {
  return JSON.stringify(example.response, null, 2);
}

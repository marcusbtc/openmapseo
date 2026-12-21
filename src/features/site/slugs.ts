export const DOCS = ["getting-started", "extension", "mcp", "agent-setup", "automation", "looker-studio", "self-host"] as const;

export const POSTS = ["rank-higher-on-google-maps", "check-google-maps-ranking", "profile-audit-checklist", "complete-your-profile", "pick-a-category", "approve-the-reply"] as const;

export const TOOLS = ["review-goal"] as const;

export type SlugDoc = (typeof DOCS)[number];
export type SlugPost = (typeof POSTS)[number];
export type SlugTool = (typeof TOOLS)[number];

export const POST_PUBLISHED_AT: Record<SlugPost, string> = {
  "rank-higher-on-google-maps": "2026-12-21",
  "check-google-maps-ranking": "2026-12-21",
  "profile-audit-checklist": "2026-12-21",
  "complete-your-profile": "2026-11-29",
  "pick-a-category": "2026-11-29",
  "approve-the-reply": "2026-11-29",
};

export const POST_UPDATED_AT: Record<SlugPost, string> = {
  "rank-higher-on-google-maps": "2026-12-21",
  "check-google-maps-ranking": "2026-12-21",
  "profile-audit-checklist": "2026-12-21",
  "complete-your-profile": "2026-12-21",
  "pick-a-category": "2026-12-21",
  "approve-the-reply": "2026-12-21",
};

export function eDoc(value: string): value is SlugDoc {
  return (DOCS as readonly string[]).includes(value);
}

export function ePost(value: string): value is SlugPost {
  return (POSTS as readonly string[]).includes(value);
}

export function eTool(value: string): value is SlugTool {
  return (TOOLS as readonly string[]).includes(value);
}

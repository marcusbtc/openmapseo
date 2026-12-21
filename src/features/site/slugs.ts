export const DOCS = ["getting-started", "extension", "mcp", "agent-setup", "automation", "looker-studio", "self-host"] as const;

export const POSTS = ["complete-your-profile", "pick-a-category", "approve-the-reply"] as const;

export type SlugDoc = (typeof DOCS)[number];
export type SlugPost = (typeof POSTS)[number];

export const POST_UPDATED_AT: Record<SlugPost, string> = {
  "complete-your-profile": "2026-11-29",
  "pick-a-category": "2026-11-29",
  "approve-the-reply": "2026-11-29",
};

export function eDoc(value: string): value is SlugDoc {
  return (DOCS as readonly string[]).includes(value);
}

export function ePost(value: string): value is SlugPost {
  return (POSTS as readonly string[]).includes(value);
}

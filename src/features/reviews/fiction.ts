import type { ReviewInput } from "@/platform/google-business/replies-api";

export const FICTIONAL_REVIEWS: readonly ReviewInput[] = [
  {
    id: "fic-ana",
    author: "Ana",
    stars: 5,
    text: "Great, punctual service.",
    createdAt: "2026-11-20T12:00:00.000Z",
    googleReply: null,
  },
  {
    id: "fic-bruno",
    author: "Bruno",
    stars: 2,
    text: "It took a long time to get served.",
    createdAt: "2026-11-21T12:00:00.000Z",
    googleReply: null,
  },
  {
    id: "fic-carla",
    author: "Carla",
    stars: 4,
    text: "Good, but the price was not on the profile.",
    createdAt: "2026-11-22T12:00:00.000Z",
    googleReply: "Thanks, Carla.",
  },
];


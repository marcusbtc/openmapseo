import type { ReviewInput } from "@/platform/google-business/replies-api";

export const FICTIONAL_REVIEWS: readonly ReviewInput[] = [
  {
    id: "fic-ana",
    autor: "Ana",
    estrelas: 5,
    texto: "Great, punctual service.",
    criadaEm: "2026-11-20T12:00:00.000Z",
    respostaGoogle: null,
  },
  {
    id: "fic-bruno",
    autor: "Bruno",
    estrelas: 2,
    texto: "It took a long time to get served.",
    criadaEm: "2026-11-21T12:00:00.000Z",
    respostaGoogle: null,
  },
  {
    id: "fic-carla",
    autor: "Carla",
    estrelas: 4,
    texto: "Good, but the price was not on the profile.",
    criadaEm: "2026-11-22T12:00:00.000Z",
    respostaGoogle: "Thanks, Carla.",
  },
];


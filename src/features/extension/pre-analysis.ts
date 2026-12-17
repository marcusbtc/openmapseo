import { SAMPLE_PLACE_ID } from "@/features/pre-analysis/fixtures";
import { charge } from "@/features/pre-analysis/price";
import { generate } from "@/features/pre-analysis/report";
import { requestOf } from "@/features/pre-analysis/request";

const KEYS = new Set(["placeId", "depth", "hidePending"]);
const DEPTHS = { quick: "rapida", full: "completa" } as const;

function readBody(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  for (const key of Object.keys(raw)) {
    if (!KEYS.has(key)) return null;
  }
  const fields = raw as Record<string, unknown>;
  if (fields.depth !== "quick" && fields.depth !== "full") return null;
  const read = requestOf({ placeId: fields.placeId, profundidade: DEPTHS[fields.depth], esconderPendencias: fields.hidePending });
  return read.ok ? { request: read.pedido, depth: fields.depth } : null;
}

export function summarizePreAnalysis(raw: unknown) {
  const read = readBody(raw);
  if (!read) return { ok: false as const, code: "body" };
  const { request, depth } = read;
  const openUrl = `/app/pre-analysis?placeId=${encodeURIComponent(request.placeId)}&depth=${depth}`;
  const price = charge(request.profundidade).creditos;
  if (request.placeId !== SAMPLE_PLACE_ID) {
    return {
      ok: true as const,
      sample: false,
      price,
      charged: 0,
      view: {
        name: "Pre-analysis",
        category: null,
        rating: null,
        claimed: null,
        charge: `${price} credits`,
        notice: "Open the app to read this profile from Google. Nothing was charged yet.",
        posts: null,
        reviews: null,
        competitors: null,
      },
      openUrl,
    };
  }
  const { vista } = generate(request);
  return {
    ok: true as const,
    sample: true,
    price,
    charged: 0,
    view: {
      name: vista.nome,
      category: vista.categoria,
      rating: vista.nota,
      claimed: vista.reivindicado,
      charge: vista.cobranca,
      notice: vista.sampleNotice,
      posts: vista.postsSummary,
      reviews: vista.reviewsSummary,
      competitors: vista.competitorsSummary,
    },
    openUrl,
  };
}

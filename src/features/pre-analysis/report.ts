import { preAnalysisCopy, type PreAnalysisCopy } from "./copy";
import { charge } from "./price";
import { checklistDe, scoreOf } from "./scale";
import { readStub } from "./stubs";
import { SOURCES_BY_DEPTH, type Listing, type Readings, type ReadSource, type ReadingOrigin, type Request, type Depth, type Report } from "./types";
import { pdfDe, type PdfBrand } from "./pdf";
import { vistaDe } from "./view";

class UnexpectedSource extends Error {
  readonly codigo = "fonte-inesperada";

  constructor(source: string) {
    super(source);
    this.name = "FonteInesperada";
  }
}

export function mergeReadings(request: Request, read: ReadSource): Readings {
  const sources = SOURCES_BY_DEPTH[request.profundidade];
  let listing: Listing | null = null;
  let readAt: Readings["readAt"];
  let posts: Readings["posts"] = null;
  let reviews: Readings["avaliacoes"] = null;
  let competitors: Readings["concorrentes"] = null;
  let segment: Readings["segment"] = null;

  for (const source of sources) {
    const datum = read(source, request.placeId);
    if (datum.fonte !== source) throw new UnexpectedSource(source);
    switch (datum.fonte) {
      case "business-info":
        listing = datum.ficha;
        readAt = datum.readAt;
        break;
      case "updates":
        posts = datum.posts;
        break;
      case "reviews":
        reviews = datum.avaliacoes;
        break;
      case "listings":
        competitors = datum.concorrentes;
        segment = datum.segment ?? null;
        break;
      default: {
        const never: never = datum;
        throw new UnexpectedSource(never);
      }
    }
  }

  if (!listing) throw new UnexpectedSource("business-info");
  return filter(request.profundidade, { ficha: listing, posts, avaliacoes: reviews, concorrentes: competitors, segment, readAt });
}

function filter(depth: Depth, readings: Readings): Readings {
  if (depth === "rapida") {
    return { ...readings, posts: null, avaliacoes: null, concorrentes: null, segment: null };
  }
  return readings;
}

export function buildReport(input: { pedido: Request; readings: Readings; origem?: ReadingOrigin }): Report {
  const readings = filter(input.pedido.profundidade, input.readings);
  const checklist = checklistDe(readings);
  return {
    pedido: input.pedido,
    origem: input.origem ?? "exemplo",
    cobranca: charge(input.pedido.profundidade),
    readings,
    checklist,
    score: scoreOf(checklist),
  };
}

function deliver(report: Report, copy: PreAnalysisCopy, brand?: PdfBrand) {
  return { report, pdf: pdfDe(report, brand, copy), vista: vistaDe(report, copy) };
}

export function generate(request: Request, read: ReadSource = readStub, copy: PreAnalysisCopy = preAnalysisCopy()) {
  return deliver(buildReport({ pedido: request, readings: mergeReadings(request, read) }), copy);
}

export function generateFromReadings(request: Request, readings: Readings, brand?: PdfBrand, copy: PreAnalysisCopy = preAnalysisCopy()) {
  return deliver(buildReport({ pedido: request, readings, origem: "real" }), copy, brand);
}

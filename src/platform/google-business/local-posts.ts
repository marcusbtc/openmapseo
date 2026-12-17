export const CTA_KINDS = ["LEARN_MORE", "BOOK", "ORDER", "SHOP", "SIGN_UP", "CALL"] as const;
export type CtaKind = (typeof CTA_KINDS)[number];
export const TEXT_MAX = 1500;
const URL_MAX = 2000;

export type Draft = { texto: string; cta: CtaKind | null; ctaUrl: string | null; imagem: string | null };

export type DraftError = "texto_vazio" | "texto_longo" | "cta_invalido" | "cta_url" | "imagem_url";

export type GooglePost = Draft & {
  name: string;
  tipo: string;
  editavel: boolean;
  estado: string | null;
  criadaEm: string | null;
  link: string | null;
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

function isCtaKind(v: unknown): v is CtaKind {
  return typeof v === "string" && (CTA_KINDS as readonly string[]).includes(v);
}

function https(v: unknown): string | null {
  const t = str(v);
  if (!t || t.length > URL_MAX) return null;
  try {
    const u = new URL(t);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function readDraft(input: unknown): { ok: true; rascunho: Draft } | { ok: false; erro: DraftError } {
  const e = obj(input);
  const text = typeof e.texto === "string" ? e.texto.replace(/\r\n/g, "\n").trim() : "";
  if (!text) return { ok: false, erro: "texto_vazio" };
  if ([...text].length > TEXT_MAX) return { ok: false, erro: "texto_longo" };
  const rawCta = str(e.cta);
  if (rawCta && rawCta !== "none" && !isCtaKind(rawCta)) return { ok: false, erro: "cta_invalido" };
  const cta = isCtaKind(rawCta) ? rawCta : null;
  let ctaUrl: string | null = null;
  if (cta && cta !== "CALL") {
    ctaUrl = https(e.ctaUrl);
    if (!ctaUrl) return { ok: false, erro: "cta_url" };
  }
  let image: string | null = null;
  if (str(e.imagem)) {
    image = https(e.imagem);
    if (!image) return { ok: false, erro: "imagem_url" };
  }
  return { ok: true, rascunho: { texto: text, cta, ctaUrl, imagem: image } };
}

export function readLocalPost(v: unknown): GooglePost | null {
  const p = obj(v);
  const name = str(p.name);
  if (!name) return null;
  const kind = str(p.topicType) ?? "STANDARD";
  const button = obj(p.callToAction);
  const cta = isCtaKind(button.actionType) ? button.actionType : null;
  const photo = (Array.isArray(p.media) ? p.media.map(obj) : []).find((m) => m.mediaFormat === undefined || m.mediaFormat === "PHOTO");
  return {
    name,
    tipo: kind,
    editavel: kind === "STANDARD",
    estado: str(p.state),
    criadaEm: str(p.createTime),
    link: https(p.searchUrl),
    texto: str(p.summary) ?? "",
    cta,
    ctaUrl: cta && cta !== "CALL" ? https(button.url) : null,
    imagem: https(photo?.googleUrl) ?? https(photo?.sourceUrl),
  };
}

function button(r: Draft): Obj | undefined {
  if (!r.cta) return undefined;
  return r.cta === "CALL" ? { actionType: "CALL" } : { actionType: r.cta, url: r.ctaUrl };
}

const media = (r: Draft) => (r.imagem ? [{ mediaFormat: "PHOTO", sourceUrl: r.imagem }] : []);

export function newBody(r: Draft, language: string): Obj {
  const c: Obj = { languageCode: language, topicType: "STANDARD", summary: r.texto };
  const b = button(r);
  if (b) c.callToAction = b;
  if (r.imagem) c.media = media(r);
  return c;
}

export function editBody(before: Draft, after: Draft): { mascara: string[]; corpo: Obj } {
  const mascara: string[] = [];
  const body: Obj = {};
  if (before.texto !== after.texto) {
    mascara.push("summary");
    body.summary = after.texto;
  }
  if (before.cta !== after.cta || before.ctaUrl !== after.ctaUrl) {
    mascara.push("callToAction");
    const b = button(after);
    if (b) body.callToAction = b;
  }
  if (before.imagem !== after.imagem) {
    mascara.push("media");
    body.media = media(after);
  }
  return { mascara, corpo: body };
}

import { list, obj, str, type Obj } from "@/platform/json";

export const CTA_KINDS = ["LEARN_MORE", "BOOK", "ORDER", "SHOP", "SIGN_UP", "CALL"] as const;
export type CtaKind = (typeof CTA_KINDS)[number];
export const TEXT_MAX = 1500;
const URL_MAX = 2000;

export type Draft = { text: string; cta: CtaKind | null; ctaUrl: string | null; image: string | null };

export type DraftError = "texto_vazio" | "texto_longo" | "cta_invalido" | "cta_url" | "imagem_url";

export type GooglePost = Draft & {
  name: string;
  type: string;
  editable: boolean;
  state: string | null;
  createdAt: string | null;
  link: string | null;
};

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

export function readDraft(input: unknown): { ok: true; draft: Draft } | { ok: false; error: DraftError } {
  const e = obj(input);
  const text = typeof e.text === "string" ? e.text.replace(/\r\n/g, "\n").trim() : "";
  if (!text) return { ok: false, error: "texto_vazio" };
  if ([...text].length > TEXT_MAX) return { ok: false, error: "texto_longo" };
  const rawCta = str(e.cta);
  if (rawCta && rawCta !== "none" && !isCtaKind(rawCta)) return { ok: false, error: "cta_invalido" };
  const cta = isCtaKind(rawCta) ? rawCta : null;
  let ctaUrl: string | null = null;
  if (cta && cta !== "CALL") {
    ctaUrl = https(e.ctaUrl);
    if (!ctaUrl) return { ok: false, error: "cta_url" };
  }
  let image: string | null = null;
  if (str(e.image)) {
    image = https(e.image);
    if (!image) return { ok: false, error: "imagem_url" };
  }
  return { ok: true, draft: { text, cta, ctaUrl, image } };
}

export function readLocalPost(v: unknown): GooglePost | null {
  const p = obj(v);
  const name = str(p.name);
  if (!name) return null;
  const kind = str(p.topicType) ?? "STANDARD";
  const button = obj(p.callToAction);
  const cta = isCtaKind(button.actionType) ? button.actionType : null;
  const photo = list(p.media).map(obj).find((m) => m.mediaFormat === undefined || m.mediaFormat === "PHOTO");
  return {
    name,
    type: kind,
    editable: kind === "STANDARD",
    state: str(p.state),
    createdAt: str(p.createTime),
    link: https(p.searchUrl),
    text: str(p.summary) ?? "",
    cta,
    ctaUrl: cta && cta !== "CALL" ? https(button.url) : null,
    image: https(photo?.googleUrl) ?? https(photo?.sourceUrl),
  };
}

function button(r: Draft): Obj | undefined {
  if (!r.cta) return undefined;
  return r.cta === "CALL" ? { actionType: "CALL" } : { actionType: r.cta, url: r.ctaUrl };
}

const media = (r: Draft) => (r.image ? [{ mediaFormat: "PHOTO", sourceUrl: r.image }] : []);

export function newBody(r: Draft, language: string): Obj {
  const c: Obj = { languageCode: language, topicType: "STANDARD", summary: r.text };
  const b = button(r);
  if (b) c.callToAction = b;
  if (r.image) c.media = media(r);
  return c;
}

export function editBody(before: Draft, after: Draft): { mask: string[]; body: Obj } {
  const mask: string[] = [];
  const body: Obj = {};
  if (before.text !== after.text) {
    mask.push("summary");
    body.summary = after.text;
  }
  if (before.cta !== after.cta || before.ctaUrl !== after.ctaUrl) {
    mask.push("callToAction");
    const b = button(after);
    if (b) body.callToAction = b;
  }
  if (before.image !== after.image) {
    mask.push("media");
    body.media = media(after);
  }
  return { mask, body };
}

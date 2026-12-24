import "server-only";

import { quote } from "@/features/gbp/prices";
import { spendCredits } from "@/features/gbp/record";
import { refundCredits } from "@/features/reviews/draft-charge";
import { generateImage, type GeminiImageAnswer, type GeminiImageConfig, type ReferenceImage } from "@/platform/ai/image";
import { imageAi } from "@/platform/ai/saved";
import { readProfileBrand } from "@/features/profile-brand/store";
import { db } from "@/platform/db/db";
import { uploadPostPhoto, type PostPhotoUpload } from "@/platform/google-business/post-photo-upload";
import { translator } from "@/platform/i18n/translator";
import { readUploadedImage } from "@/platform/uploads";

import type { WritingLanguage } from "./ai-writer";
import { checkImagePrompt, composeImagePrompt, imagePromptParts, imageSubject, type ImageFacts, type ImagePromptParts, type ImagePromptProblem } from "./image-prompt";

export const POST_IMAGE_ITEM = "postImage" as const;
const PROMPT_NAMESPACE = "app.calendario.aiImage.prompt";

export type ImageDeps = {
  config: GeminiImageConfig | null;
  generate: (config: GeminiImageConfig, prompt: string, references: readonly ReferenceImage[]) => Promise<GeminiImageAnswer>;
  store?: (bytes: Uint8Array) => Promise<PostPhotoUpload>;
};

export const realImageDeps = async (): Promise<ImageDeps> => ({ config: await imageAi(), generate: (config, prompt, references) => generateImage(config, prompt, undefined, undefined, references) });

const storeAiImage = (bytes: Uint8Array) => uploadPostPhoto(bytes, "ai");

export async function aiImagesOn(): Promise<boolean> {
  return (await imageAi()) !== null;
}

export type ImageFailure = ImagePromptProblem | "blocked" | "ia" | "timeout" | "saldo" | "repeat" | "off" | "store";

export type ImageOutcome = { ok: true; url: string; imageId: string; charged: number; prompt: string } | { ok: false; erro: ImageFailure };

export async function imageFacts(accountId: string, profileId: string | null): Promise<ImageFacts> {
  const [profile, account, brand] = await Promise.all([
    profileId ? db.googleProfile.findFirst({ where: { id: profileId, accountId }, select: { name: true, category: true, city: true } }) : null,
    db.account.findUnique({ where: { id: accountId }, select: { name: true } }),
    profileId ? readProfileBrand(accountId, profileId) : null,
  ]);
  const colors = [brand?.color, brand?.accent].filter((color): color is string => Boolean(color));
  return { name: profile?.name || account?.name || "", category: profile?.category ?? null, city: profile?.city ?? null, colors, look: brand?.imageStyle ?? null };
}

export async function referenceImages(accountId: string, profileId: string | null): Promise<ReferenceImage[]> {
  const brand = profileId ? await readProfileBrand(accountId, profileId) : null;
  const images = await Promise.all((brand?.references ?? []).map(readUploadedImage));
  return images.filter((image) => image !== null);
}

export function promptPartsFor(language: WritingLanguage, facts: ImageFacts): ImagePromptParts {
  return imagePromptParts(translator(language, PROMPT_NAMESPACE), facts);
}

export async function defaultImagePrompt(accountId: string, profileId: string | null, language: WritingLanguage, post: { titulo: string; texto: string }, facts?: ImageFacts): Promise<string> {
  return composeImagePrompt(promptPartsFor(language, facts ?? (await imageFacts(accountId, profileId))), imageSubject(post.titulo, post.texto));
}

function imageIdOf(url: string): string {
  return url.split("/").pop()?.replace(/\.jpg$/, "") ?? "";
}

function failureOf(answer: Extract<GeminiImageAnswer, { ok: false }>): "blocked" | "ia" | "timeout" {
  if (answer.failure === "blocked") return "blocked";
  if (answer.failure === "timeout") return "timeout";
  return "ia";
}

export async function makeImage(deps: ImageDeps & { config: GeminiImageConfig }, prompt: string, references: readonly ReferenceImage[] = []): Promise<{ ok: true; url: string; imageId: string } | { ok: false; erro: "blocked" | "ia" | "timeout" | "store" }> {
  const answer = await deps.generate(deps.config, prompt, references);
  if (!answer.ok) return { ok: false, erro: failureOf(answer) };
  const stored = await (deps.store ?? storeAiImage)(answer.bytes);
  if (!stored.ok) return { ok: false, erro: "store" };
  return { ok: true, url: stored.url, imageId: imageIdOf(stored.url) };
}

export async function chargeImages(accountId: string, quantity: number, reference: string): Promise<{ ok: true; charged: number } | { ok: false; erro: "saldo" | "repeat" }> {
  const spent = await spendCredits(accountId, POST_IMAGE_ITEM, quantity, reference, { source: "real" });
  if (!spent.ok) return { ok: false, erro: "saldo" };
  if (spent.charged === 0 && quote(POST_IMAGE_ITEM, quantity) > 0) return { ok: false, erro: "repeat" };
  return { ok: true, charged: spent.charged };
}

export async function refundImages(accountId: string, credits: number, reference: string): Promise<void> {
  await refundCredits(accountId, POST_IMAGE_ITEM, credits, reference);
}

export async function generatePostImage(accountId: string, profileId: string | null, rawPrompt: string, key: string, given?: ImageDeps): Promise<ImageOutcome> {
  const facts = await imageFacts(accountId, profileId);
  const checked = checkImagePrompt(rawPrompt, facts.name);
  if (!checked.ok) return { ok: false, erro: checked.erro };
  const deps = given ?? (await realImageDeps());
  const config = deps.config;
  if (!config) return { ok: false, erro: "off" };
  const references = await referenceImages(accountId, profileId);
  const reference = `post-image:${key.slice(0, 80)}`;
  const paid = await chargeImages(accountId, 1, reference);
  if (!paid.ok) return paid;
  const made = await makeImage({ ...deps, config }, checked.prompt, references);
  if (!made.ok) {
    await refundImages(accountId, paid.charged, reference);
    return { ok: false, erro: made.erro };
  }
  return { ok: true, url: made.url, imageId: made.imageId, charged: paid.charged, prompt: checked.prompt };
}

import "server-only";

import { chargedWork } from "@/features/gbp/charged-work";
import { creditCharge } from "@/features/gbp/credit-charge";
import { generateImage, type GeminiImageAnswer, type GeminiImageConfig, type ReferenceImage } from "@/platform/ai/image";
import { imageAi } from "@/platform/ai/saved";
import { readProfileBrand } from "@/features/profile-brand/store";
import { db } from "@/platform/db/db";
import { publicPhotoBase, uploadPostPhoto, type PostPhotoUpload } from "@/platform/google-business/post-photo-upload";
import { translator } from "@/platform/i18n/translator";

import type { WritingLanguage } from "../ai-writer";
import { imageDirection } from "../image-direction";
import { saveToLibrary } from "./image-library";
import { placeLogo } from "./image-logo";
import { checkImagePrompt, composeImagePrompt, imagePromptParts, imageSubject, type ImageFacts, type ImagePromptParts, type ImagePromptProblem } from "./image-prompt";
import { PHOTO_RECIPE, type ImageRecipe } from "./image-recipes";
import { brandLogo, referenceImages } from "./image-sources";

export const POST_IMAGE_ITEM = "postImage" as const;
const PROMPT_NAMESPACE = "app.calendario.aiImage.prompt";

export type ImageDeps = {
  config: GeminiImageConfig | null;
  generate(config: GeminiImageConfig, prompt: string, references: readonly ReferenceImage[]): Promise<GeminiImageAnswer>;
  store?: (bytes: Uint8Array) => Promise<PostPhotoUpload>;
};

export const realImageDeps = async (): Promise<ImageDeps> => ({ config: await imageAi(), generate: (config, prompt, references) => generateImage(config, prompt, undefined, undefined, references) });

const storeAiImage = (bytes: Uint8Array) => uploadPostPhoto(bytes, "ai");

export async function canStoreImages({ store }: ImageDeps): Promise<boolean> {
  return Boolean(store) || (await publicPhotoBase()) !== null;
}

export async function aiImagesOn(): Promise<boolean> {
  return (await imageAi()) !== null;
}

export type ImageFailure = ImagePromptProblem | "blocked" | "ia" | "timeout" | "saldo" | "repeat" | "off" | "store" | "reference" | "logo";

export type PaidImage = { url: string; imageId: string; prompt: string; charged: number };
export type ImageOutcome = ({ ok: true } & PaidImage) | { ok: false; error: ImageFailure };

export async function imageFacts(accountId: string, profileId: string | null): Promise<ImageFacts> {
  const [profile, account, brand] = await Promise.all([
    profileId ? db.googleProfile.findFirst({ where: { id: profileId, accountId }, select: { name: true, category: true, city: true } }) : null,
    db.account.findUnique({ where: { id: accountId }, select: { name: true } }),
    profileId ? readProfileBrand(accountId, profileId) : null,
  ]);
  const colors = [brand?.color, brand?.accent].filter((color): color is string => Boolean(color));
  return { name: profile?.name || account?.name || "", category: profile?.category ?? null, city: profile?.city ?? null, colors, look: brand?.imageStyle ?? null };
}

function promptPartsFor(language: WritingLanguage, facts: ImageFacts): ImagePromptParts {
  return imagePromptParts(translator(language, PROMPT_NAMESPACE), facts);
}

export async function defaultImagePrompt(accountId: string, profileId: string | null, language: WritingLanguage, post: { titulo: string; texto: string }, facts?: ImageFacts): Promise<string> {
  return composeImagePrompt(promptPartsFor(language, facts ?? (await imageFacts(accountId, profileId))), imageSubject(post.titulo, post.texto));
}

export async function orderPrompt(accountId: string, profileId: string | null, language: WritingLanguage, recipe: ImageRecipe, subject: string): Promise<string> {
  const parts = promptPartsFor(language, await imageFacts(accountId, profileId));
  return recipe === PHOTO_RECIPE ? [parts.lead, subject.trim()].filter(Boolean).join(" ") : composeImagePrompt(parts, subject);
}

function imageIdOf(url: string): string {
  return url.split("/").pop()?.replace(/\.jpg$/, "") ?? "";
}

function failureOf(answer: Extract<GeminiImageAnswer, { ok: false }>): "blocked" | "ia" | "timeout" {
  if (answer.failure === "blocked") return "blocked";
  if (answer.failure === "timeout") return "timeout";
  return "ia";
}

export type ImagePlan = { prompt: string; recipe: ImageRecipe; category: string | null; references: readonly ReferenceImage[]; logo: Uint8Array | null };

const fullPrompt = ({ prompt, recipe, category, references, logo }: ImagePlan) => [prompt, imageDirection({ recipe, category, references: references.length, logo: logo !== null })].filter(Boolean).join("\n\n");

export async function makeImage(deps: ImageDeps & { config: GeminiImageConfig }, plan: ImagePlan): Promise<{ ok: true; url: string; imageId: string } | { ok: false; error: "blocked" | "ia" | "timeout" | "store" }> {
  const answer = await deps.generate(deps.config, fullPrompt(plan), plan.references);
  if (!answer.ok) return { ok: false, error: failureOf(answer) };
  const finished = plan.logo ? await placeLogo(answer.bytes, plan.logo).catch(() => null) : answer.bytes;
  const stored = finished && (await (deps.store ?? storeAiImage)(finished));
  if (!stored?.ok) return { ok: false, error: "store" };
  return { ok: true, url: stored.url, imageId: imageIdOf(stored.url) };
}

export const notPaid = ({ code }: { code: "balance" | "repeat" }) => ({ ok: false, error: code === "balance" ? "saldo" : "repeat" }) as const;

export type ImageOrder = { prompt: string; recipe?: ImageRecipe; references?: readonly string[] | null; logo?: boolean };

export function generatePostImage(accountId: string, profileId: string | null, order: ImageOrder, key: string, given?: ImageDeps): Promise<ImageOutcome> {
  return paidPostImage(accountId, profileId, order, key, async (image) => ({ ok: true as const, ...image }), given);
}

export async function paidPostImage<Outcome extends { ok: boolean }>(
  accountId: string,
  profileId: string | null,
  order: ImageOrder,
  key: string,
  deliver: (image: PaidImage) => Promise<Outcome>,
  given?: ImageDeps,
): Promise<Outcome | { ok: false; error: ImageFailure }> {
  const { recipe = "auto", references: chosen = null } = order;
  const facts = await imageFacts(accountId, profileId);
  const checked = checkImagePrompt(order.prompt, facts.name);
  if (!checked.ok) return { ok: false, error: checked.error };
  const deps = given ?? (await realImageDeps());
  const config = deps.config;
  if (!config) return { ok: false, error: "off" };
  if (!(await canStoreImages(deps))) return { ok: false, error: "store" };
  const [references, logo] = await Promise.all([referenceImages(accountId, profileId, chosen), order.logo ? brandLogo(accountId, profileId) : null]);
  if ((chosen && references.length < chosen.length) || (recipe === PHOTO_RECIPE && !references.length)) return { ok: false, error: "reference" };
  if (order.logo && !logo) return { ok: false, error: "logo" };
  return chargedWork(creditCharge({ accountId, item: POST_IMAGE_ITEM, reference: `post-image:${key.slice(0, 80)}`, source: "real" }), notPaid, async ({ charged }) => {
    const made = await makeImage({ ...deps, config }, { prompt: checked.prompt, recipe, category: facts.category, references, logo });
    if (!made.ok) return { ok: false as const, error: made.error };
    await saveToLibrary(accountId, profileId, made.url, recipe).catch(() => undefined);
    return deliver({ url: made.url, imageId: made.imageId, prompt: checked.prompt, charged });
  });
}

import "server-only";

import { z } from "zod";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { requireKeyOwner } from "@/features/account-api/owner";
import { accountProfile, fail, profileId } from "@/features/account-api/shared";
import { LOGO_MAX_BYTES, type LogoChange } from "@/features/agency/brand-save";
import { EMPTY_PROFILE_BRAND, IMAGE_STYLE_MAX, REFERENCES_MAX, type ProfileBrand } from "@/features/profile-brand/model";
import { addReference, removeReference, saveProfileBrand, type ReferenceChange } from "@/features/profile-brand/save";
import { readProfileBrand } from "@/features/profile-brand/store";
import { TranslatableError } from "@/platform/i18n/error";

import { base64Field, decodeBase64 } from "./content-tools";

const profileBrandOutput = z.object({
  profileId: z.string(),
  name: z.string(),
  logoUrl: z.string().nullable(),
  color: z.string().nullable().describe("Main hex colour."),
  accent: z.string().nullable().describe("Second hex colour."),
  imageStyle: z.string().nullable().describe("What AI post images should look like."),
  referencePhotos: z.array(z.string()).describe("Photos AI post images take their look from."),
  usedOnReports: z.boolean().describe("true when the monthly report of this profile shows this logo and colour in place of the agency's."),
});

function view(profile: { id: string; name: string }, brand: ProfileBrand) {
  return { profileId: profile.id, name: profile.name, logoUrl: brand.logoUrl, color: brand.color, accent: brand.accent, imageStyle: brand.imageStyle, referencePhotos: brand.references, usedOnReports: brand.onReports };
}

const getProfileBrand = defineAction({
  name: "get_profile_brand",
  description: "Brand of one business: logo, colours, and the style and reference photos for AI post images. Read only.",
  scope: "read",
  method: "GET",
  path: "/profile-brand",
  input: z.object({ profile_id: profileId }),
  output: profileBrandOutput,
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    return view(profile, (await readProfileBrand(accountId, profile.id)) ?? EMPTY_PROFILE_BRAND);
  },
});

const FIELD_FAILURES = { color: "marca_cor", accent: "marca_cor", imageStyle: "marca_estilo" } as const;

function imageFailure(error: Error, field: "logo" | "referencia"): never {
  return fail(error instanceof TranslatableError && error.chave === "grande" ? `${field}_grande` : `${field}_formato`);
}

function checkReference(change: ReferenceChange): void {
  if (change.ok) return;
  if ("image" in change) imageFailure(change.image, "referencia");
  fail(change.reason === "full" ? "referencias_demais" : "referencias_ocupado");
}

function logoOf(args: Record<string, unknown>): LogoChange {
  if (typeof args.logo_base64 === "string") return { kind: "bytes", bytes: decodeBase64(args.logo_base64, "logo_base64") };
  return args.remove_logo === true ? { kind: "remove" } : { kind: "keep" };
}

const saveProfileBrandTool = defineAction({
  name: "save_profile_brand",
  description: "Change the brand of one business. Only the fields sent change. use_on_reports puts this logo and colour on its next monthly reports in place of the agency's. Free. Owner or manager key only.",
  scope: "write",
  method: "POST",
  path: "/profile-brand",
  input: z.object({
    profile_id: profileId,
    color: z.string().max(7).optional().describe("Main hex colour. An empty string clears it."),
    accent: z.string().max(7).optional().describe("Second hex colour. An empty string clears it."),
    image_style: z.string().max(IMAGE_STYLE_MAX).optional().describe("What AI post images should look like. An empty string clears it."),
    use_on_reports: z.boolean().optional(),
    logo_base64: base64Field(LOGO_MAX_BYTES, "Logo image (JPEG, PNG, WebP or GIF)").optional(),
    remove_logo: z.boolean().optional(),
    add_reference_base64: base64Field(LOGO_MAX_BYTES, `Reference photo to add, up to ${REFERENCES_MAX}`).optional(),
    remove_reference: z.string().max(300).optional().describe("Address from referencePhotos."),
  }),
  output: profileBrandOutput,
  async run(context, args) {
    await requireKeyOwner(context, "gerirConta");
    const { accountId } = context;
    const profile = await accountProfile(accountId, args.profile_id);
    const saved = await saveProfileBrand(accountId, profile.id, { color: args.color, accent: args.accent, imageStyle: args.image_style, onReports: args.use_on_reports }, logoOf(args));
    if (!saved.ok) return "field" in saved ? fail(FIELD_FAILURES[saved.field]) : imageFailure(saved.image, "logo");
    if (typeof args.remove_reference === "string") checkReference(await removeReference(accountId, profile.id, args.remove_reference));
    if (typeof args.add_reference_base64 === "string") checkReference(await addReference(accountId, profile.id, decodeBase64(args.add_reference_base64, "add_reference_base64")));
    return view(profile, (await readProfileBrand(accountId, profile.id)) ?? saved.brand);
  },
});

export const PROFILE_BRAND_ACTIONS: AccountAction[] = [getProfileBrand, saveProfileBrandTool];

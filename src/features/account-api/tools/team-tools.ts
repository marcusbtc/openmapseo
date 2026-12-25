import "server-only";

import { z } from "zod";

import { saveBrand, LOGO_MAX_BYTES, type LogoChange } from "@/features/agency/brand-save";
import { brandForReport } from "@/features/agency/brand-model";
import { readSavedBrand } from "@/features/agency/brand";
import { inviteMember } from "@/features/team/invite-mail";
import type { TeamRole } from "@/features/team/roles";
import { removeMember, revokeInvite, updateMember } from "@/features/team/team";
import { TranslatableError } from "@/platform/i18n/error";
import { translator } from "@/platform/i18n/translator";
import { prisma } from "@/platform/db/prisma";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { base64Field, decodeBase64 } from "./content-tools";
import { requireKeyOwner } from "@/features/account-api/owner";
import { fail, idempotencyKey, isoDate } from "@/features/account-api/shared";

const ROLES = { owner: "dono", manager: "gerente", analyst: "analista", viewer: "leitor" } as const satisfies Record<string, TeamRole>;
type RoleName = keyof typeof ROLES;
const ROLE_NAMES = Object.keys(ROLES) as [RoleName, ...RoleName[]];

const role = z.enum(ROLE_NAMES).describe("owner and manager see every profile; analyst and viewer only the profiles in profile_ids. Only owners manage the team.");
const profileIds = z.array(z.string().min(1).max(64)).max(5000).default([]).describe("Profiles an analyst or viewer may see. Ignored for owner and manager.");
const memberId = z.string().min(1).max(64).describe("Member id from list_team_members.");

const inviteTeamMember = defineAction({
  name: "invite_team_member",
  description: "Invite a person to the account by email with a role. The invite link is emailed when the server can send email, and returned here either way. It works for 7 days. Owner key only.",
  scope: "write",
  permission: "gerirEquipe",
  method: "POST",
  path: "/team/invites",
  idempotency: "replay",
  input: z.object({ email: z.string().trim().toLowerCase().email().max(200), role, profile_ids: profileIds, language: z.enum(["en", "pt-BR", "es"]).default("en").describe("Language of the invite email."), idempotency_key: idempotencyKey }),
  output: z.object({ id: z.string(), email: z.string(), role: z.enum(ROLE_NAMES), link: z.string().describe("Invite link for the person to open."), emailed: z.boolean(), expiresAt: isoDate }),
  async run(context, args) {
    const owner = await requireKeyOwner(context, "gerirEquipe");
    const sent = await inviteMember(context.accountId, owner.userId, String(args.email), ROLES[args.role as RoleName], args.profile_ids as string[], translator(String(args.language), "app.equipe"));
    if (!sent.ok) return fail(sent.codigo);
    const invite = await prisma.teamInvite.findUnique({ where: { id: sent.id }, select: { expiresAt: true } });
    return { id: sent.id, email: String(args.email), role: args.role as RoleName, link: sent.link, emailed: sent.emailed, expiresAt: (invite?.expiresAt ?? new Date()).toISOString() };
  },
});

const revokeTeamInvite = defineAction({
  name: "revoke_team_invite",
  description: "Cancel an invite that was not accepted yet. Owner key only.",
  scope: "write",
  permission: "gerirEquipe",
  method: "POST",
  path: "/team/invites/{id}/revoke",
  destructive: true,
  input: z.object({ id: z.string().min(1).max(64).describe("Invite id from list_team_members.") }),
  output: z.object({ id: z.string(), revoked: z.literal(true) }),
  async run(context, args) {
    await requireKeyOwner(context, "gerirEquipe");
    const id = String(args.id);
    const open = await prisma.teamInvite.count({ where: { id, accountId: context.accountId, acceptedAt: null } });
    if (!open) return fail("nao_achou");
    await revokeInvite(context.accountId, id);
    return { id, revoked: true as const };
  },
});

const updateTeamMember = defineAction({
  name: "update_team_member",
  description: "Change the role of a team member and, for analyst and viewer, the profiles they see. The API keys a person created do not work while that person is an analyst or viewer. The account always keeps one owner, and a key cannot change the person who created it. Owner key only.",
  scope: "write",
  permission: "gerirEquipe",
  method: "POST",
  path: "/team/members/{id}",
  input: z.object({ id: memberId, role, profile_ids: profileIds }),
  output: z.object({ id: z.string(), role: z.enum(ROLE_NAMES), profileIds: z.array(z.string()) }),
  async run(context, args) {
    const owner = await requireKeyOwner(context, "gerirEquipe");
    const done = await updateMember(context.accountId, owner.userId, String(args.id), ROLES[args.role as RoleName], args.profile_ids as string[]);
    if (!done.ok) return fail(done.codigo);
    const access = await prisma.profileAccess.findMany({ where: { userId: String(args.id) }, select: { profileId: true } });
    return { id: String(args.id), role: args.role as RoleName, profileIds: access.map((a) => a.profileId) };
  },
});

const removeTeamMember = defineAction({
  name: "remove_team_member",
  description: "Remove a person from the account and revoke the API keys they created. The account always keeps one owner, and a key cannot remove the person who created it. Owner key only.",
  scope: "write",
  permission: "gerirEquipe",
  method: "POST",
  path: "/team/members/{id}/remove",
  destructive: true,
  input: z.object({ id: memberId }),
  output: z.object({ id: z.string(), removed: z.literal(true) }),
  async run(context, args) {
    const owner = await requireKeyOwner(context, "gerirEquipe");
    const done = await removeMember(context.accountId, owner.userId, String(args.id));
    if (!done.ok) return fail(done.codigo);
    return { id: String(args.id), removed: true as const };
  },
});

const brandOutput = z.object({ name: z.string(), logoUrl: z.string().nullable(), color: z.string(), site: z.string().nullable(), email: z.string().nullable(), phone: z.string().nullable(), footer: z.string(), showsOpenMapSeo: z.boolean() });

function logoChange(args: Record<string, unknown>): LogoChange {
  if (typeof args.logo_base64 === "string") return { kind: "bytes", bytes: decodeBase64(args.logo_base64, "logo_base64") };
  if (typeof args.logo_url === "string") return { kind: "url", url: args.logo_url };
  return args.remove_logo === true ? { kind: "remove" } : { kind: "keep" };
}

const LOGO_ERRORS: Record<string, string> = { grande: "logo_grande", formato: "logo_formato" };

const saveBrandAction = defineAction({
  name: "save_brand",
  description: "Change the brand used on client reports: name, logo, colour, contact details and footer. Only the fields sent change. Free. Owner or manager key only.",
  scope: "write",
  method: "POST",
  path: "/brand",
  input: z.object({
    name: z.string().max(80).optional(),
    color: z.string().max(7).optional().describe("Hex colour, for example #1F6FEB."),
    site: z.string().max(200).optional().describe("Send an empty string to clear it."),
    email: z.string().max(200).optional().describe("Send an empty string to clear it."),
    phone: z.string().max(40).optional().describe("Send an empty string to clear it."),
    footer: z.string().max(200).optional().describe("Send an empty string to clear it."),
    hide_open_map_seo: z.boolean().optional().describe("true to leave the Open Map SEO mention out of reports."),
    logo_base64: base64Field(LOGO_MAX_BYTES, "Logo image (JPEG, PNG, WebP or GIF)").optional(),
    logo_url: z.string().url().regex(/^https:\/\//).max(500).optional().describe("https address of a logo that reports link to. Use logo_base64 to store the image on this server."),
    remove_logo: z.boolean().optional(),
  }),
  output: brandOutput,
  async run(context, args) {
    await requireKeyOwner(context, "gerirConta");
    const [stored, account] = await Promise.all([readSavedBrand(context.accountId), prisma.account.findUnique({ where: { id: context.accountId }, select: { name: true } })]);
    const current = brandForReport(stored, account?.name ?? null);
    const pick = (value: unknown, fallback: string | null) => (typeof value === "string" ? value : (fallback ?? ""));
    const saved = await saveBrand(
      context.accountId,
      {
        nome: pick(args.name, current.nome),
        cor: pick(args.color, current.cor),
        site: pick(args.site, current.site),
        email: pick(args.email, current.email),
        telefone: pick(args.phone, current.telefone),
        rodape: pick(args.footer, stored?.rodape ?? null),
        ocultarOpenMap: typeof args.hide_open_map_seo === "boolean" ? args.hide_open_map_seo : !current.showOpenMap,
      },
      logoChange(args),
    );
    if (!saved.ok) return "campo" in saved ? fail(`marca_${saved.campo}`) : fail(saved.logo instanceof TranslatableError ? (LOGO_ERRORS[saved.logo.chave] ?? "logo_formato") : "logo_formato");
    const brand = brandForReport(saved.brand, account?.name ?? null);
    return { name: brand.nome, logoUrl: brand.logoUrl, color: brand.cor, site: brand.site, email: brand.email, phone: brand.telefone, footer: brand.rodape, showsOpenMapSeo: brand.showOpenMap };
  },
});

export const TEAM_ACTIONS: AccountAction[] = [inviteTeamMember, revokeTeamInvite, updateTeamMember, removeTeamMember, saveBrandAction];

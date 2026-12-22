import "server-only";

import { publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";
import { EmailUnavailable, sendEmail } from "@/platform/email";
import { composeEmail } from "@/platform/email-content";

import type { TeamRole } from "./roles";
import { createInvite, type InviteResult } from "./team";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type InviteSent = { ok: true; id: string; link: string; emailed: boolean } | Extract<InviteResult, { ok: false }>;

export async function inviteMember(accountId: string, inviterId: string, email: string, role: TeamRole, profiles: readonly string[], t: Translate): Promise<InviteSent> {
  const created = await createInvite(accountId, inviterId, email, role, profiles);
  if (!created.ok) return created;
  const link = `${await publicUrl()}/invite/${created.token}`;
  const [account, inviter] = await Promise.all([
    db.account.findUnique({ where: { id: accountId }, select: { name: true, agencyBrand: { select: { name: true } } } }),
    db.user.findUnique({ where: { id: inviterId }, select: { name: true } }),
  ]);
  const agency = account?.agencyBrand?.name || account?.name || "Open Map SEO";
  try {
    const content = composeEmail(t("mailSubject", { agency }), [
      t("mailBody", { inviter: inviter?.name ?? "", agency, role: t(`role.${role}`) }),
      { link, label: t("mailButton") },
      t("mailFoot"),
    ]);
    await sendEmail(email, content.subject, content.html, { text: content.text, requireProvider: true });
    return { ok: true, id: created.id, link, emailed: true };
  } catch (error) {
    if (!(error instanceof EmailUnavailable)) console.error("[team] invite", error);
    return { ok: true, id: created.id, link, emailed: false };
  }
}

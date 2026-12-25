import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { listActiveKeys } from "@/features/account-api/keys";
import { inviteAction, removeMemberAction, resendInviteAction, revokeInviteAction, updateMemberAction } from "@/features/team/actions";
import { routeGuard } from "@/features/team/guard";
import { ROLES } from "@/platform/auth/roles";
import { currentScope } from "@/features/team/scope";
import { TeamScreen } from "@/features/team/screen";
import { readTeam } from "@/features/team/team";
import { dateFormatter } from "@/platform/i18n/dates";

import "@/ui/styles/settings.css";
import "@/features/team/screen.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("team")) } };
}

export default async function TeamPage() {
  const lockout = await routeGuard("/app/team");
  if (lockout) return lockout;
  const scope = await currentScope();
  if (!scope) return null;
  const [{ members, invites, clients }, keys, locale] = await Promise.all([readTeam(scope.accountId), listActiveKeys(scope.accountId), getLocale()]);
  const day = dateFormatter(locale, { day: "numeric", month: "short" });
  return (
    <TeamScreen
      me={scope.userId}
      members={members
        .map((m) => ({ id: m.id, name: m.name, email: m.email, photo: m.photo, role: m.role, clientIds: m.profiles, keyCount: keys.filter((key) => key.createdById === m.id).length }))
        .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role))}
      invites={invites.map((i) => ({ id: i.id, email: i.email, role: i.role, clientIds: i.profiles, expired: i.state === "vencido", until: day.format(i.expiresAt) }))}
      clients={clients}
      actions={{ invite: inviteAction, update: updateMemberAction, remove: removeMemberAction, revoke: revokeInviteAction, resend: resendInviteAction }}
    />
  );
}

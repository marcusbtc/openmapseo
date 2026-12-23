import "server-only";

import { refreshStaleBusinessesAction, updateBusinessesAction } from "@/features/businesses/actions";
import { GoogleAccountsCard, type AccountsCardData } from "@/features/businesses/google-accounts";
import { isOAuthEnabled } from "@/features/connections/oauth";
import { dateTime } from "@/features/health/screen";
import type { GoogleAccountsView } from "@/platform/google-business/account-status-store";

export function accountsCardData(view: GoogleAccountsView, locale: string): AccountsCardData {
  return {
    email: view.email,
    listedAt: view.listedAt ? dateTime(view.listedAt, locale) : null,
    listError: view.listError,
    totals: view.totals,
    accounts: view.accounts.map((a) => ({ ...a, readAt: a.readAt ? dateTime(a.readAt, locale) : null })),
    invitations: view.invitations.map(({ name, targetName, address }) => ({ name, targetName, address })),
  };
}

export function reconnectHref(): string {
  return isOAuthEnabled("google-empresa") ? "/api/app/connect/google-empresa" : "/app/connections";
}

type SectionProps = { view: GoogleAccountsView; locale: string; canEdit: boolean; expired: boolean; listHref: string; showNotInUse: boolean };

export function GoogleAccountsSection({ view, locale, canEdit, expired, listHref, showNotInUse }: SectionProps) {
  return (
    <GoogleAccountsCard
      data={accountsCardData(view, locale)}
      canEdit={canEdit}
      expired={expired}
      reconnectHref={reconnectHref()}
      listHref={listHref}
      showNotInUse={showNotInUse}
      stale={canEdit && !expired && view.stale}
      refresh={updateBusinessesAction}
      refreshStale={refreshStaleBusinessesAction}
    />
  );
}

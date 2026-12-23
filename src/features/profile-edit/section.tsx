import { db } from "@/platform/db/db";

import { ProfileFieldsEditor } from "./editor";
import { LocationEditor } from "./location-editor";
import { editableProfile } from "./service";

export async function ProfileFieldsSection({ accountId, profileId, canEdit }: { accountId: string; profileId: string; canEdit: boolean }) {
  const [profile, connection] = await Promise.all([
    editableProfile(accountId, profileId),
    db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: "GOOGLE_BUSINESS" } }, select: { validatedAt: true } }),
  ]);
  if (!profile || !connection?.validatedAt) return null;
  return (
    <>
      <ProfileFieldsEditor profileId={profile.id} businessName={profile.name} canEdit={canEdit} />
      <LocationEditor profileId={profile.id} businessName={profile.name} canEdit={canEdit} />
    </>
  );
}

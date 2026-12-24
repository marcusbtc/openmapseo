import { quote } from "@/features/gbp/prices";
import { AI_DRAFT_ITEM, aiWritingOn } from "@/features/posts/writing/ai-drafts";
import { editableProfile } from "@/features/profile-edit/service";
import { db } from "@/platform/db/db";

import { DescriptionWriter } from "./writer";

export async function DescriptionWriterSection({ accountId, profileId, canEdit }: { accountId: string; profileId: string; canEdit: boolean }) {
  if (!(await aiWritingOn())) return null;
  const [profile, connection] = await Promise.all([
    editableProfile(accountId, profileId),
    db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: "GOOGLE_BUSINESS" } }, select: { validatedAt: true } }),
  ]);
  if (!profile || !connection?.validatedAt) return null;
  return <DescriptionWriter profileId={profile.id} businessName={profile.name} price={quote(AI_DRAFT_ITEM)} canEdit={canEdit} />;
}

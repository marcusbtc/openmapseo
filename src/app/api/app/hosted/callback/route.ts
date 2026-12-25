import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";

import { connectWith } from "@/features/hosted/connect";
import { backToSettings, keptSignIn, refusalOf } from "@/features/hosted/sign-in-route";
import { finishSignIn } from "@/platform/hosted/sign-in";
import { serverTranslation } from "@/platform/i18n/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const refusal = await refusalOf(request);
  if (refusal) return refusal;
  const t = await serverTranslation("app.hosted.notice");
  const signedIn = await finishSignIn(keptSignIn(request), request.nextUrl.searchParams);
  if (!signedIn.ok) return backToSettings({ ok: false, message: t(signedIn.failure) }, request);
  const connected = await connectWith(signedIn.connection);
  if (!connected.ok) return backToSettings({ ok: false, message: t(connected.failure) }, request);
  revalidatePath("/app", "layout");
  return backToSettings({ ok: true, message: t("connected", { account: connected.account }) }, request);
}

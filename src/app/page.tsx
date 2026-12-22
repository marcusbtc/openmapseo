import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { localizedPath } from "@/features/site/locale-route";
import { sessionUser } from "@/platform/auth/session";
import { isInstalled } from "@/platform/config";
import { parseLocale } from "@/platform/i18n/locale";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!(await isInstalled())) redirect("/setup");
  if (await sessionUser()) redirect("/app");
  redirect(localizedPath("/login", parseLocale(await getLocale())));
}

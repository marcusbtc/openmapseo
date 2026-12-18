import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ClientsScreen } from "@/features/clients/clients-screen";
import { routeGuard } from "@/features/team/guard";
import { currentScope } from "@/features/team/scope";
import { screenTitle } from "@/demo/health";

import "@/features/clients/clients.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("clients")) } };
}

export default async function ClientsPage() {
  const lockout = await routeGuard("/app/clients");
  if (lockout) return lockout;
  const scope = await currentScope();
  if (!scope) return null;
  return <ClientsScreen accountId={scope.accountId} />;
}

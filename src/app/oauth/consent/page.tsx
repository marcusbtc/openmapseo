import { AuthorizeScreen } from "@/features/mcp-auth/authorize-screen";

export const dynamic = "force-dynamic";

export default async function ConsentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <AuthorizeScreen search={await searchParams} />;
}

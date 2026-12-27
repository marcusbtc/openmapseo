import { ApprovalScreen } from "@/features/mcp-auth/approval-screen";

export const dynamic = "force-dynamic";

export default async function ApprovalPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ApprovalScreen search={await searchParams} />;
}

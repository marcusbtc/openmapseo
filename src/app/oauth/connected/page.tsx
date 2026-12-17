import { ConnectedScreen } from "@/features/mcp-auth/connected-screen";

export const dynamic = "force-dynamic";

export default async function ConnectedPage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  return <ConnectedScreen state={(await searchParams).state} />;
}

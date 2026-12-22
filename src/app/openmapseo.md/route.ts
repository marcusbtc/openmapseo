import { installText } from "@/features/integrations/agent-skill";
import { publicOrigin } from "@/features/site/public";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(installText(publicOrigin()), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

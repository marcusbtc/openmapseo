import { skillZip, SKILL_ZIP_NAME } from "@/features/integrations/agent-skill";
import { publicOrigin } from "@/features/site/public";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const zip = skillZip(publicOrigin());
  return new Response(new Uint8Array(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Length": String(zip.length),
      "Content-Disposition": `attachment; filename="${SKILL_ZIP_NAME}"`,
      "Cache-Control": "public, max-age=3600",
    },
  });
}

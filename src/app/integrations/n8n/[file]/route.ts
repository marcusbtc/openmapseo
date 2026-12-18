import { isN8nTemplate, n8nTemplate } from "@/features/integrations/n8n-templates";
import { publicOrigin } from "@/features/site/public";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!isN8nTemplate(file)) return new Response(null, { status: 404 });
  return new Response(`${JSON.stringify(n8nTemplate(file, publicOrigin()), null, 2)}\n`, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `inline; filename="${file}"`,
      "Cache-Control": "public, max-age=3600",
    },
  });
}

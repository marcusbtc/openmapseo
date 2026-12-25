import path from "node:path";

import { userIsAdmin } from "@/features/admin/admin-access";
import { extensionOpen } from "@/features/extension/access";
import { accountHasPaid } from "@/platform/selling/account";
import { buttonPrices } from "@/features/extension/start";
import { extensionFiles, extensionVersion, withServer, zipStore } from "@/features/extension/zip";
import { getAppSession } from "@/platform/auth/app-session";
import { auth } from "@/platform/auth/auth";
import { publicUrl } from "@/platform/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const [session, app] = await Promise.all([auth(), getAppSession()]);
  if (!session || !app.accountId) return new Response(null, { status: 404 });
  const [admin, paid] = await Promise.all([userIsAdmin(), accountHasPaid(app.accountId)]);
  if (!extensionOpen({ admin, paid })) return new Response(null, { status: 404 });
  const files = withServer(extensionFiles(path.join(process.cwd(), "extension")), { origin: await publicUrl(request), ...buttonPrices() });
  const zip = zipStore(files);
  return new Response(new Uint8Array(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Length": String(zip.length),
      "Content-Disposition": `attachment; filename="openmapseo-extension-${extensionVersion(files)}.zip"`,
      "Cache-Control": "private, no-store",
    },
  });
}

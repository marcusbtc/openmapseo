import path from "node:path";

import { userIsAdmin } from "@/features/admin/admin-access";
import { extensionOpen } from "@/features/extension/access";
import { accountHasPaid } from "@/features/paywall/store";
import { envKey } from "@/features/extension/token";
import { extensionFiles, extensionVersion, withPublicKey, zipStore } from "@/features/extension/zip";
import { getAppSession } from "@/platform/auth/app-session";
import { auth } from "@/platform/auth/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const [session, app] = await Promise.all([auth(), getAppSession()]);
  if (!session || !app.accountId) return new Response(null, { status: 404 });
  const [admin, paid] = await Promise.all([userIsAdmin(), accountHasPaid(app.accountId)]);
  if (!extensionOpen({ admin, paid })) return new Response(null, { status: 404 });
  const packed = extensionFiles(path.join(process.cwd(), "extension"));
  const key = envKey(process.env.OPENMAPSEO_EXTENSION_PRIVATE_KEY);
  const files = key ? withPublicKey(packed, key.publicKey) : packed;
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

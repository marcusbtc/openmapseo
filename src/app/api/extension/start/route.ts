import { NextResponse } from "next/server";

import { userIsAdmin } from "@/features/admin/admin-access";
import { extensionOpen } from "@/features/extension/access";
import { fromExtension, startFromExtension } from "@/features/extension/start";
import { accountHasPaid } from "@/platform/selling/account";
import { hasPermission } from "@/features/team/scope";
import { sessionUser } from "@/platform/auth/session";

export const dynamic = "force-dynamic";

function answer(body: object, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  if (!fromExtension(req.headers.get("origin"))) return answer({ ok: false, code: "origin" }, 403);
  const user = await sessionUser();
  if (!user) return answer({ ok: false, code: "signedOut" }, 401);
  if (!(await hasPermission("escrever"))) return answer({ ok: false, code: "role" }, 403);
  const [admin, paid] = await Promise.all([userIsAdmin(), accountHasPaid(user.accountId)]);
  if (!extensionOpen({ admin, paid })) return answer({ ok: false, code: "purchase" }, 403);
  const started = await startFromExtension(user.accountId, await req.json().catch(() => null), Date.now());
  return answer(started, started.ok ? 200 : 400);
}

import { NextResponse } from "next/server";

import { userIsAdmin } from "@/features/admin/admin-access";
import { auth } from "@/platform/auth/auth";
import { errorText, serverTranslation } from "@/platform/i18n/server";
import { saveImageBuffer } from "@/platform/uploads";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!(await userIsAdmin())) return new NextResponse(null, { status: 404 });
  const t = await serverTranslation("servidor.foto");
  if (!(await auth())) return NextResponse.json({ erro: t("entreDeNovo") }, { status: 401 });
  const bytes = Buffer.from(await req.arrayBuffer());
  if (!bytes.length || bytes.length > 8 * 1024 * 1024) return NextResponse.json({ erro: t("vaziaOuGrande") }, { status: 400 });
  try {
    const url = await saveImageBuffer(bytes, "buffer", "slide", { maxWidth: 1080 });
    return NextResponse.json({ url });
  } catch (e) {
    return NextResponse.json({ erro: (await errorText(e)) ?? t("salvarFalhou") }, { status: 400 });
  }
}

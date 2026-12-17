import { NextResponse } from "next/server";

import { errorText, serverTranslation } from "@/platform/i18n/server";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/prisma";
import { removeUploadedImage, saveImageBuffer } from "@/platform/uploads";
import { MAX_PROFILE_PHOTO_SIZE, PROFILE_PHOTO_MIME_HEADER, validateProfilePhotoFile } from "@/features/account/profile-client";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const s = await auth();
  const t = await serverTranslation("servidor.foto");
  if (!s) return NextResponse.json({ error: t("entreDeNovo") }, { status: 401 });
  const bytes = Buffer.from(await req.arrayBuffer());
  const v = validateProfilePhotoFile({ type: req.headers.get(PROFILE_PHOTO_MIME_HEADER) ?? "", size: bytes.length });
  if (!v.ok) return NextResponse.json({ error: t(v.codigo) }, { status: 400 });
  if (bytes.length > MAX_PROFILE_PHOTO_SIZE) return NextResponse.json({ error: t("tamanho") }, { status: 400 });
  try {
    const url = await saveImageBuffer(bytes, "perfil", "foto", { maxWidth: 512 });
    const before = await prisma.user.findUnique({ where: { id: s.user.id }, select: { profilePhoto: true } });
    await prisma.user.update({ where: { id: s.user.id }, data: { profilePhoto: url } });
    await removeUploadedImage(before?.profilePhoto);
    return NextResponse.json({ fotoPerfil: url });
  } catch (e) {
    return NextResponse.json({ error: (await errorText(e)) ?? t("salvarFalhou") }, { status: 400 });
  }
}

export async function DELETE() {
  const s = await auth();
  if (!s) return NextResponse.json({ error: (await serverTranslation("servidor.foto"))("entreDeNovo") }, { status: 401 });
  const before = await prisma.user.findUnique({ where: { id: s.user.id }, select: { profilePhoto: true } });
  await prisma.user.update({ where: { id: s.user.id }, data: { profilePhoto: null } });
  await removeUploadedImage(before?.profilePhoto);
  return NextResponse.json({ fotoPerfil: null });
}

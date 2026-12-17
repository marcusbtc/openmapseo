import { NextResponse } from "next/server";

import { prisma } from "@/platform/db/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await context.params;
  const path = segments.map((s) => decodeURIComponent(s)).join("/");
  if (!path || path.includes("..")) return new NextResponse("Not found", { status: 404 });
  const a = await prisma.storedFile.findUnique({ where: { path: path } });
  if (!a) return new NextResponse("Not found", { status: 404 });
  const image = a.type.startsWith("image/") && a.type !== "image/svg+xml";
  return new NextResponse(new Uint8Array(a.data), {
    status: 200,
    headers: {
      "Content-Type": a.type,
      "Content-Length": String(a.size),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      ...(image ? {} : { "Content-Disposition": "attachment" }),
    },
  });
}

import { NextResponse } from "next/server";

import { openInvite } from "@/features/team/team";
import { INVITE_COOKIE, INVITE_COOKIE_OPTIONS } from "@/platform/auth/cookies";

export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await openInvite(token))) return new NextResponse(null, { status: 410 });
  const response = new NextResponse(null, { status: 204 });
  response.cookies.set(INVITE_COOKIE, token, INVITE_COOKIE_OPTIONS);
  return response;
}

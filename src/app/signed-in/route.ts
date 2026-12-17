import { NextResponse } from "next/server";

import { landingPath } from "@/features/access/landing";
import { publicUrl } from "@/platform/config";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return NextResponse.redirect(`${await publicUrl(request)}${await landingPath()}`, 303);
}

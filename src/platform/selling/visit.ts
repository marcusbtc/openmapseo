import type { NextRequest, NextResponse } from "next/server";

type RememberChosenOffer = (request: NextRequest, route: string, response: NextResponse) => NextResponse;

export const rememberChosenOffer: RememberChosenOffer = (_request, _route, response) => response;

import type { NextConfig } from "next";

type Rewrites = Extract<Awaited<ReturnType<NonNullable<NextConfig["rewrites"]>>>, unknown[]>;
type HeaderRules = Awaited<ReturnType<NonNullable<NextConfig["headers"]>>>;

export const SITE_REWRITES: Rewrites = [];

export const SITE_HEADER_RULES: HeaderRules = [];

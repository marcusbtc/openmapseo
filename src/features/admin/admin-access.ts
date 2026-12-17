import "server-only";

import { notFound } from "next/navigation";

import { auth } from "@/platform/auth/auth";

export async function userIsAdmin(): Promise<boolean> {
  const session = await auth();
  return session?.user.role === "SUPER_ADMIN";
}

export async function blockUnlessAdmin(): Promise<void> {
  if (!(await userIsAdmin())) notFound();
}

export type SignedInUser = { id: string; nome: string; email: string; accountId: string };

let current: SignedInUser | null = null;

export function signInAs(user: SignedInUser | null): void {
  current = user;
}

export async function sessionUser(): Promise<SignedInUser | null> {
  return current;
}

export async function signedInUser(): Promise<SignedInUser | null> {
  return current;
}

export async function requireUser(): Promise<SignedInUser> {
  if (!current) throw new Error("Signed out.");
  return current;
}

export async function endSession(): Promise<void> {
  current = null;
}

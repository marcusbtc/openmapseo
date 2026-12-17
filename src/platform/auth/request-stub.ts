type CookieEntry = { name: string; value: string };

const state = globalThis as unknown as { __authTestCookie?: string };

export function setRequestCookie(cookie: string): void {
  state.__authTestCookie = cookie;
}

function entries(): CookieEntry[] {
  return (state.__authTestCookie ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => ({ name: part.slice(0, part.indexOf("=")), value: part.slice(part.indexOf("=") + 1) }));
}

const store = {
  get: (name: string) => entries().find((entry) => entry.name === name),
  getAll: () => entries(),
  has: (name: string) => entries().some((entry) => entry.name === name),
  set: () => undefined,
  delete: () => undefined,
};

export async function cookies() {
  return store;
}

export async function headers() {
  return new Headers(state.__authTestCookie ? { cookie: state.__authTestCookie } : {});
}

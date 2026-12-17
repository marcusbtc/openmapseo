const emptyCookies = { get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined };

export async function cookies() {
  return emptyCookies;
}

export async function headers() {
  return new Headers();
}

export function oneAtATime() {
  const queues = new Map<string, Promise<unknown>>();
  return async <T>(key: string, run: () => Promise<T>): Promise<T> => {
    const current = (queues.get(key) ?? Promise.resolve()).then(run);
    const settled = current.catch(() => undefined);
    queues.set(key, settled);
    try {
      return await current;
    } finally {
      if (queues.get(key) === settled) queues.delete(key);
    }
  };
}

type Listener = () => void;

const lostListeners = new Set<Listener>();
const saidListeners = new Set<(text: string) => void>();
const openingListeners = new Set<Listener>();
let opening = 0;

export function onLostAnswer(listener: Listener): () => void {
  lostListeners.add(listener);
  return () => lostListeners.delete(listener);
}

export function answerLost(error: unknown): void {
  console.error(error);
  for (const listener of lostListeners) listener();
}

export function onSaid(listener: (text: string) => void): Listener {
  saidListeners.add(listener);
  return () => saidListeners.delete(listener);
}

export function say(text: string): void {
  for (const listener of saidListeners) listener(text);
}

export function onOpening(listener: Listener): () => void {
  openingListeners.add(listener);
  return () => openingListeners.delete(listener);
}

export function isOpening(): boolean {
  return opening > 0;
}

export function startOpening(): () => void {
  opening += 1;
  for (const listener of openingListeners) listener();
  return () => {
    opening -= 1;
    for (const listener of openingListeners) listener();
  };
}

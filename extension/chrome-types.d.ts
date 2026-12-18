interface StorageArea {
  get(key: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string | string[]): Promise<void>;
}

declare const chrome: {
  i18n: {
    getMessage(name: string): string;
  };
  storage: {
    local: StorageArea;
  };
  runtime: {
    getURL(path: string): string;
    getManifest(): { version: string };
    sendMessage(message: unknown): Promise<{ ok?: boolean; enabled?: boolean; code?: string; view?: Record<string, unknown>; openUrl?: string; origin?: string; name?: string; url?: string; saved?: number } | null>;
    onMessage: {
      addListener(fn: (message: unknown, sender: unknown, responder: (response: unknown) => void) => boolean | void): void;
    };
  };
};

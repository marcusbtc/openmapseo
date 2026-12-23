declare const chrome: {
  i18n: {
    getMessage(name: string, substitutions?: string | string[]): string;
    getUILanguage(): string;
  };
  runtime: {
    getURL(path: string): string;
    sendMessage(message: unknown): Promise<{ ok: boolean } | undefined>;
    onMessage: {
      addListener(fn: (message: { kind?: unknown; place?: unknown; depth?: unknown } | null, sender: unknown, reply: (response: unknown) => void) => boolean | void): void;
    };
  };
  tabs: {
    create(options: { url: string }): Promise<unknown>;
  };
};

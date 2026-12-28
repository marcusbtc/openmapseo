const REFUSED = "refused: ";

export const refusedError = (emails: readonly string[]): string => REFUSED + emails.join(", ");

export const refusedEmails = (sendError: string): string | null => (sendError.startsWith(REFUSED) ? sendError.slice(REFUSED.length) : null);

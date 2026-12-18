import { logError, type ErrorContext } from "./errors";

export type JobReporter = (error: unknown, ctx: ErrorContext) => Promise<void>;

let reporter: JobReporter = (error, ctx) => logError(error, ctx);

export function replaceJobReporter(next: JobReporter): () => void {
  const previous = reporter;
  reporter = next;
  return () => {
    reporter = previous;
  };
}

export async function reportJobError(job: string, error: unknown, context: { accountId?: string | null } = {}): Promise<void> {
  const tags: Record<string, string> = { job, ...(context.accountId ? { account_id: context.accountId } : {}) };
  try {
    await reporter(error, { metodo: "CRON", rota: `cron/${job}`, tipo: "job", tags });
  } catch {
    return;
  }
}

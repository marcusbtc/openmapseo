#!/usr/bin/env node
import { logError } from "../src/platform/observability/errors.ts";

const [step = "deploy", ...words] = process.argv.slice(2);
try { process.loadEnvFile(); } catch {}
await logError(new Error(words.join(" ") || `${step} failed`), { metodo: "DEPLOY", rota: `deploy/${step}`, tipo: "deploy", tags: { job: step } });

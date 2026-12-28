#!/bin/sh
set -e
cd "$(dirname "$0")/../.."
export PORT="${PORT:-3000}" EVAL_DIR="${EVAL_DIR:-/tmp/openmapseo-demo}"
export EVAL_PUBLIC_URL="${1:-http://localhost:$PORT}" EVAL_OUTSIDE_LOG="$EVAL_DIR/outside.jsonl"
export DATABASE_URL="file:$EVAL_DIR/app.db" APP_SECRET="agent-evaluation-secret-of-32-chars" APP_URL="$EVAL_PUBLIC_URL"
export EVAL_SERVICES="$PWD/evals/agent/demo-mail.mjs" RESEND_API_KEY="demo" EMAIL_FROM="demo@example.com"
mkdir -p "$EVAL_DIR"
rm -f "$EVAL_DIR/app.db"
npx prisma db push
npx next build
npx tsx evals/agent/demo.ts
exec sh evals/agent/serve.sh

#!/bin/sh
export DATABASE_URL="file:${EVAL_DIR:-/tmp/eval}/app.db" APP_SECRET="agent-evaluation-secret-of-32-chars" APP_URL="${EVAL_PUBLIC_URL-https://seo.example.com}"
export NODE_OPTIONS="--import $(cd "$(dirname "$0")" && pwd)/network.mjs"
export GOOGLE_OAUTH_CLIENT_ID="${GOOGLE_OAUTH_CLIENT_ID:-evaluation.apps.googleusercontent.com}" GOOGLE_OAUTH_CLIENT_SECRET="${GOOGLE_OAUTH_CLIENT_SECRET:-evaluation-secret}"
export DATAFORSEO_LOGIN="evaluation" DATAFORSEO_PASSWORD="evaluation"
exec npx next start -p "${PORT:-3000}"

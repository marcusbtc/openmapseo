#!/bin/sh
set -e
arquivo=/segredos/env
[ -s "$arquivo" ] && exit 0
gerar() { head -c 48 /dev/urandom | base64 | tr -d '/+=\n' | cut -c1-40; }
umask 022
{
  printf 'export CRON_SECRET="${CRON_SECRET:-%s}"\n' "$(gerar)"
} > "$arquivo"
echo "Segredos gerados em $arquivo"

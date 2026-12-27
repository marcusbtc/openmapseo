#!/bin/sh
set -e

give_to_app() {
  [ -d "$1" ] || return 0
  find "$1/" \( ! -user node -o ! -group node \) -exec chown -h node:node {} + 2>/dev/null || true
}

sqlite_file() {
  case "$DATABASE_URL" in
    file:*) file=${DATABASE_URL#file:}; echo "${file%%\?*}" ;;
    *) echo dados/app.db ;;
  esac
}

closest_existing() {
  place=$1
  while [ ! -e "$place" ]; do place=$(dirname "$place"); done
  echo "$place"
}

print_what_this_user_cannot_use() {
  database=$(sqlite_file)
  for place in dados "$(dirname "$database")" "$database" "$BACKUP_DIR" "$EMAIL_OUTBOX_DIR"; do
    [ -z "$place" ] || [ -w "$(closest_existing "$place")" ] || echo "$place"
  done
  [ ! -e /segredos/env ] || [ -r /segredos/env ] || echo /segredos/env
}

if [ "$1" = --cannot-use ]; then
  print_what_this_user_cannot_use
  exit 0
fi

[ "$(id -u)" = 0 ] || exec "$@"

mkdir -p dados 2>/dev/null || true
give_to_app dados
give_to_app /segredos

as_app="setpriv --reuid=node --regid=node --init-groups --inh-caps=-all --bounding-set=-all --no-new-privs"
blocked=$($as_app sh "$0" --cannot-use) || blocked="the change of user"
if [ -n "$blocked" ]; then
  echo "The app keeps running as root, because its own user (1000:1000) cannot use: $(echo "$blocked" | sort -u | tr '\n' ' ')" >&2
  exec "$@"
fi

[ "$HOME" != /root ] || export HOME=/home/node
exec $as_app "$@"

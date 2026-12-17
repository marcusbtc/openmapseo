#!/bin/sh
set -e
. /segredos/env
base="http://sistema:${PORT:-3000}/api/cron"
chamar() { echo "wget -q -O /dev/null --header='Authorization: Bearer $CRON_SECRET' $base/$1"; }
cat > /etc/crontabs/root <<CRON
7 * * * * $(chamar scheduled-runs)
5 */2 * * * $(chamar profile-alerts)
30 12 * * * $(chamar client-reports)
*/5 * * * * $(chamar scheduled-posts)
17 * * * * $(chamar profile-protection)
CRON
echo "Agenda pronta: $(wc -l < /etc/crontabs/root) rotinas"
exec crond -f -l 8

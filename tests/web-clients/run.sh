#!/usr/bin/env bash
# Lance les VRAIS serveurs web (PHP et Python/Flask) contre un faux service REST, puis teste chaque page dans Chromium.
# Prérequis : php, python3 + flask, node + playwright (NODE_PATH=$(npm root -g)).  Usage : tests/web-clients/run.sh [préfixe-captures]
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
export API_PORT=18110
export TRANSLATOR_URL="http://127.0.0.1:$API_PORT/translator/api" TRANSLATOR_USER=sabrine TRANSLATOR_PASSWORD='Pä55wörd'
unset HTTPS_PROXY HTTP_PROXY https_proxy http_proxy; export NO_PROXY=127.0.0.1,localhost

php -S 127.0.0.1:18111 -t "$ROOT/clients/php-client" >/dev/null 2>&1 &
(cd "$ROOT/clients/python-client" && python3 web_app.py --port 18112 >/dev/null 2>&1) &
trap 'kill $(jobs -p) 2>/dev/null' EXIT
sleep 2

status=0
for target in "PHP|http://127.0.0.1:18111/" "Python|http://127.0.0.1:18112/"; do
  name="${target%%|*}"; url="${target#*|}"
  echo "===== Interface web $name ($url) ====="
  node "$ROOT/tests/web-clients/web-ui-test.js" "$url" ${1:+"$1-$name"} || status=1
done
exit $status

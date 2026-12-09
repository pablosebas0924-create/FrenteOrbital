#!/bin/bash
# Frente Orbital — arranca el servidor del juego y el proxy dentro del
# contenedor. Si cualquiera de los dos se cae, el contenedor termina con error
# y Docker lo vuelve a arrancar (restart: unless-stopped en compose.yaml).
# Con "docker stop" (SIGTERM) para los dos y sale limpio.
set -uo pipefail

node_modules/.bin/tsx src/server/Server.ts &
server=$!
node scripts/frente/proxy.mjs "${FRENTE_PORT:-8080}" &
proxy=$!

stop() {
  kill -TERM "$server" "$proxy" 2>/dev/null
  wait
  exit 0
}
trap stop TERM INT

wait -n "$server" "$proxy"
status=$?
echo "frente-entrypoint: un proceso ha terminado (código $status); reiniciando el contenedor" >&2
kill -TERM "$server" "$proxy" 2>/dev/null
wait
exit 1

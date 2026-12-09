#!/bin/bash
# ─────────────────────────────────────────────────────────────────────────────
#  Frente Orbital — arranca el servidor del juego en tu Mac.
#
#  Doble clic en este archivo (o en la Terminal: ./jugar.command).
#  · La primera vez instala lo necesario y compila el juego (tarda unos minutos).
#  · Si tienes cloudflared instalado, crea un enlace público para que tus
#    amigos entren desde su casa y te lo copia al portapapeles.
#  · Para recompilar después de cambiar código:  ./jugar.command --rebuild
#  · Para pararlo: cierra la ventana o pulsa Ctrl+C.
# ─────────────────────────────────────────────────────────────────────────────
cd "$(dirname "$0")" || exit 1
PORT=8080   # puerta de entrada (proxy); el juego usa 3000-3002 por dentro

falta_node() {
  echo ""
  echo "❌ Necesitas Node.js 24 (LTS). Descárgalo de https://nodejs.org"
  echo "   o instálalo con Homebrew:  brew install node@24"
  open "https://nodejs.org/en/download" 2>/dev/null
  read -r -p "Pulsa Enter para cerrar..."
  exit 1
}

command -v node >/dev/null 2>&1 || falta_node
case "$(node -v)" in
  v24*|v25*|v26*|v27*) ;;
  *) echo "Tienes Node $(node -v)."; falta_node ;;
esac

if [ ! -d node_modules ]; then
  echo "📦 Instalando dependencias (solo la primera vez)..."
  npm run inst || { read -r -p "Ha fallado la instalación. Enter para cerrar..."; exit 1; }
fi

if [ ! -f static/index.html ] || [ "$1" = "--rebuild" ]; then
  echo "🔨 Compilando el juego (unos minutos)..."
  npm run build-prod || { read -r -p "Ha fallado la compilación. Enter para cerrar..."; exit 1; }
fi

echo "🚀 Arrancando el servidor..."
# Sin ADMIN_BOT_API_KEY: la API de administración queda apagada. Con una
# clave fija escrita aquí (el repositorio es público) cualquiera que viese el
# enlace de cloudflared podría usarla.
GAME_ENV=dev \
DOMAIN=localhost \
GIT_COMMIT=frente-orbital \
TURNSTILE_SITE_KEY=1x00000000000000000000AA \
  npx tsx src/server/Server.ts > servidor.log 2>&1 &
SERVER_PID=$!
node scripts/frente/proxy.mjs "$PORT" > proxy.log 2>&1 &
PROXY_PID=$!
trap 'kill $SERVER_PID $PROXY_PID 2>/dev/null; exit' INT TERM EXIT

for _ in $(seq 1 90); do
  curl -s -o /dev/null "http://localhost:3000" && \
    curl -s -o /dev/null "http://localhost:$PORT" && break
  sleep 1
done

echo ""
echo "✅ Frente Orbital está en marcha:  http://localhost:$PORT"
IP_LOCAL=$(ipconfig getifaddr en0 2>/dev/null)
[ -n "$IP_LOCAL" ] && echo "   Amigos en tu misma WiFi:     http://$IP_LOCAL:$PORT"
open "http://localhost:$PORT" 2>/dev/null

if command -v cloudflared >/dev/null 2>&1; then
  echo ""
  echo "🌍 Creando enlace público para tus amigos..."
  cloudflared tunnel --no-autoupdate --url "http://localhost:$PORT" 2>&1 |
    while IFS= read -r line; do
      url=$(echo "$line" | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com')
      if [ -n "$url" ]; then
        echo ""
        echo "👉 Pasa este enlace a tus amigos:  $url"
        echo "   (ya está copiado en el portapapeles)"
        echo "$url" | pbcopy
      fi
    done
else
  echo ""
  echo "ℹ️  Para que entren amigos desde su casa instala cloudflared:"
  echo "      brew install cloudflared"
  echo "   y vuelve a abrir este archivo."
  wait $SERVER_PID
fi

#!/bin/bash
# Frente Orbital — pone la VM al día con el último main de GitHub.
#
# Lo lanza el workflow "Deploy" por SSH después de cada push a main con el
# CI en verde; también se puede lanzar a mano en la VM:
#   ~/FrenteOrbital/deploy/oracle/deploy.sh
#
# Construye la imagen nueva mientras la vieja sigue sirviendo, y solo
# entonces cambia de contenedor (las partidas en curso se cortan en ese
# momento: el servidor las guarda en memoria). Termina con error si el
# juego no arranca sano, para que GitHub lo marque en rojo.

# Todo va dentro de main(): bash lee el script entero antes de ejecutarlo,
# así que el "git reset" de abajo puede cambiar este mismo archivo sin
# romper la ejecución en curso.
main() {
  set -euo pipefail
  # El commit a desplegar (el workflow pasa el que pasó el CI); sin
  # argumento, el último de main.
  local target="${1:-origin/main}"
  local repo
  repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
  cd "$repo"

  echo "==> Descargando main de GitHub"
  git fetch --quiet origin main
  target="$(git rev-parse --verify "$target^{commit}")"
  if ! git merge-base --is-ancestor "$target" origin/main; then
    echo "El commit $target no está en main; no se despliega" >&2
    exit 1
  fi
  # Dos pushes seguidos: si ya está desplegado uno más nuevo, este no
  # debe volver atrás.
  if [ "$target" != "$(git rev-parse HEAD)" ] &&
    git merge-base --is-ancestor "$target" HEAD; then
    echo "==> Ya está desplegada una versión más nueva ($(git rev-parse --short HEAD)); nada que hacer"
    exit 0
  fi
  git reset --hard --quiet "$target"
  GIT_COMMIT="$(git rev-parse --short HEAD)"
  export GIT_COMMIT
  echo "    commit $GIT_COMMIT: $(git log -1 --format=%s)"

  cd deploy/oracle
  if [ ! -f .env ]; then
    echo "Falta deploy/oracle/.env (cp env.example .env y pon tu SITE_ADDRESS)" >&2
    exit 1
  fi

  echo "==> Construyendo la imagen (unos minutos)"
  docker compose build game

  echo "==> Cambiando al contenedor nuevo"
  docker compose up -d --remove-orphans

  echo "==> Esperando a que el juego responda"
  local status=""
  for _ in $(seq 1 60); do
    status="$(docker inspect --format '{{.State.Health.Status}}' \
      "$(docker compose ps -q game)" 2>/dev/null || true)"
    if [ "$status" = "healthy" ]; then
      break
    fi
    sleep 5
  done
  if [ "$status" != "healthy" ]; then
    echo "El juego no ha arrancado bien (estado: ${status:-desconocido}). Últimos logs:" >&2
    docker compose logs --tail 80 game >&2
    exit 1
  fi

  # Imágenes viejas fuera, para no llenar el disco con cada despliegue.
  docker image prune -f >/dev/null
  echo "==> Frente Orbital $GIT_COMMIT en marcha"
}

main "$@"

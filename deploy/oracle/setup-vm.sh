#!/bin/bash
# Frente Orbital — preparación de una VM Ubuntu recién creada (una sola vez).
#
# En la VM, como el usuario "ubuntu":
#   curl -fsSL https://raw.githubusercontent.com/pablosebas0924-create/FrenteOrbital/main/deploy/oracle/setup-vm.sh -o setup-vm.sh
#   bash setup-vm.sh mijuego.duckdns.org
#
# El argumento es la dirección del juego (un dominio que apunte a la IP de la
# VM, para tener HTTPS) o ":80" para servirlo solo por HTTP en la IP.
#
# Instala Docker y git, abre los puertos 80 y 443 en el cortafuegos de
# Ubuntu, clona el repositorio en ~/FrenteOrbital, escribe deploy/oracle/.env
# y arranca el juego.

main() {
  set -euo pipefail
  local site="${1:-}"
  local repo_url="${REPO_URL:-https://github.com/pablosebas0924-create/FrenteOrbital.git}"
  local dir="$HOME/FrenteOrbital"

  if [ -z "$site" ]; then
    echo "Uso: bash setup-vm.sh <dominio | :80>" >&2
    exit 1
  fi

  echo "==> Paquetes del sistema"
  sudo apt-get update -qq
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git curl iptables-persistent

  if ! command -v docker >/dev/null 2>&1; then
    echo "==> Abriendo los puertos 80 y 443"
    # Las imágenes de Ubuntu de Oracle traen una regla REJECT que rechaza
    # todo salvo SSH; las nuevas van delante. Se guardan antes de instalar
    # Docker para no guardar también sus reglas (al reiniciar chocarían con
    # las que Docker crea solo). Además hay que abrirlos en la Security List
    # de la VCN, desde la consola de Oracle.
    local reject
    reject="$(sudo iptables -L INPUT --line-numbers -n | awk '$2 == "REJECT" { print $1; exit }')"
    if [ -n "$reject" ]; then
      sudo iptables -I INPUT "$reject" -p udp --dport 443 -j ACCEPT
      sudo iptables -I INPUT "$reject" -p tcp --dport 443 -j ACCEPT
      sudo iptables -I INPUT "$reject" -p tcp --dport 80 -j ACCEPT
      sudo netfilter-persistent save
    fi

    echo "==> Instalando Docker"
    curl -fsSL https://get.docker.com | sudo sh
  fi
  sudo usermod -aG docker "$USER"

  if [ ! -d "$dir/.git" ]; then
    echo "==> Clonando $repo_url"
    git clone "$repo_url" "$dir"
  fi

  echo "==> Configuración: SITE_ADDRESS=$site"
  printf 'SITE_ADDRESS=%s\n' "$site" >"$dir/deploy/oracle/.env"

  echo "==> Primer arranque (la compilación tarda unos minutos)"
  # El grupo docker aún no vale en esta sesión: sg lo aplica a este comando.
  sg docker -c "bash '$dir/deploy/oracle/deploy.sh'"

  echo
  echo "Listo. El juego está en: $( [ "$site" = ":80" ] && echo "http://<IP de la VM>" || echo "https://$site" )"
}

main "$@"

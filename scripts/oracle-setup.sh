#!/usr/bin/env bash
# Instalación de Knight Bot en una VM Ubuntu/Debian.
# Pensado para Oracle Cloud Always Free (ARM o AMD), Google Cloud e2-micro o
# cualquier VPS con Ubuntu 22.04/24.04.
#
# Uso:
#   cd Knightbot-MD
#   sudo bash scripts/oracle-setup.sh
#
# Variables opcionales:
#   APP_USER=ubuntu     usuario que ejecutará el bot (por defecto: SUDO_USER)
#   APP_DIR=/ruta       carpeta del proyecto (por defecto: la del script)
#
# Es idempotente: se puede volver a ejecutar para actualizar dependencias o
# reinstalar pm2 sin perder la sesión ni los datos.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "❌ Ejecuta este script con sudo: sudo bash scripts/oracle-setup.sh" >&2
  exit 1
fi

if ! command -v apt-get >/dev/null 2>&1; then
  echo "❌ Este script es para Ubuntu/Debian (apt)." >&2
  echo "   En Termux usa: bash scripts/termux-setup.sh" >&2
  exit 1
fi

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
APP_USER="${APP_USER:-${SUDO_USER:-root}}"

if [ "$APP_USER" = "root" ]; then
  APP_HOME="/root"
else
  APP_HOME="$(getent passwd "$APP_USER" | cut -d: -f6 || true)"
fi
if [ -z "${APP_HOME:-}" ] || [ ! -d "$APP_HOME" ]; then
  echo "❌ No se pudo resolver el home de '$APP_USER'." >&2
  exit 1
fi

run_as_app_user() {
  if [ "$APP_USER" = "root" ]; then
    bash -lc "$1"
  else
    sudo -u "$APP_USER" -H bash -lc "$1"
  fi
}

echo "==> Proyecto: $APP_DIR"
echo "==> Usuario:  $APP_USER ($APP_HOME)"
echo "==> Sistema:  $(. /etc/os-release 2>/dev/null && echo "${PRETTY_NAME:-desconocido}" || echo desconocido)"

# ---------------------------------------------------------------------------
# 1. Paquetes base
# ---------------------------------------------------------------------------
echo "==> Instalando paquetes base (git, ffmpeg, python, compilador)..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg git ffmpeg python3 python3-pip build-essential

# ---------------------------------------------------------------------------
# 2. Node.js 20+ (NodeSource instala Node 22 LTS, con soporte arm64)
# ---------------------------------------------------------------------------
NEED_NODE=1
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  if [ "${NODE_MAJOR:-0}" -ge 20 ]; then
    NEED_NODE=0
    echo "==> Node.js $(node -v) ya instalado."
  fi
fi
if [ "$NEED_NODE" -eq 1 ]; then
  echo "==> Instalando Node.js 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nodesource_setup.sh
  bash /tmp/nodesource_setup.sh
  apt-get install -y nodejs
fi

# ---------------------------------------------------------------------------
# 3. yt-dlp (respaldo local de .play/.song/.video)
# ---------------------------------------------------------------------------
if ! command -v yt-dlp >/dev/null 2>&1; then
  echo "==> Instalando yt-dlp..."
  apt-get install -y yt-dlp || python3 -m pip install --break-system-packages -U yt-dlp || true
fi

# ---------------------------------------------------------------------------
# 4. Swap en VMs con poca RAM (micro AMD de 1 GB, GCP e2-micro)
# ---------------------------------------------------------------------------
RAM_MB="$(awk '/MemTotal/ {print int($2 / 1024)}' /proc/meminfo)"
if [ "${RAM_MB:-0}" -lt 2048 ] && ! swapon --show 2>/dev/null | grep -q .; then
  echo "==> RAM baja (${RAM_MB} MB): creando swap de 2 GB..."
  if ! fallocate -l 2G /swapfile 2>/dev/null; then
    dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
  fi
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "==> Swap activo: $(swapon --show=size --noheadings | tr -d ' ')"
fi

# ---------------------------------------------------------------------------
# 5. Propiedad y dependencias
# ---------------------------------------------------------------------------
if [ "$APP_USER" != "root" ]; then
  chown -R "$APP_USER":"$APP_USER" "$APP_DIR"
fi

mkdir -p "$APP_DIR/logs" "$APP_DIR/temp" "$APP_DIR/tmp"
if [ "$APP_USER" != "root" ]; then
  chown -R "$APP_USER":"$APP_USER" "$APP_DIR/logs" "$APP_DIR/temp" "$APP_DIR/tmp"
fi

echo "==> Instalando dependencias de Node (puede tardar unos minutos)..."
run_as_app_user "cd '$APP_DIR' && npm install --legacy-peer-deps --no-audit --no-fund"

# ---------------------------------------------------------------------------
# 6. .env
# ---------------------------------------------------------------------------
if [ ! -f "$APP_DIR/.env" ]; then
  cp "$APP_DIR/.env.example" "$APP_DIR/.env"
  if [ "$APP_USER" != "root" ]; then
    chown "$APP_USER":"$APP_USER" "$APP_DIR/.env"
  fi
  echo "==> Se creó .env (edítalo antes de vincular WhatsApp)."
fi

# ---------------------------------------------------------------------------
# 7. pm2 + arranque automático
# ---------------------------------------------------------------------------
if ! command -v pm2 >/dev/null 2>&1; then
  echo "==> Instalando pm2..."
  npm install -g pm2 --no-audit --no-fund
fi

echo "==> Arrancando el bot con pm2..."
run_as_app_user "cd '$APP_DIR' && (pm2 describe knightbot >/dev/null 2>&1 && pm2 restart knightbot || pm2 start ecosystem.config.js) && pm2 save"

echo "==> Configurando el arranque automático con systemd..."
if [ "$APP_USER" = "root" ]; then
  pm2 startup systemd -u root --hp /root >/tmp/pm2-startup.log 2>&1 || true
else
  pm2 startup systemd -u "$APP_USER" --hp "$APP_HOME" >/tmp/pm2-startup.log 2>&1 || true
  # Algunas versiones de pm2 solo imprimen el comando; lo ejecutamos si hace falta.
  if grep -q 'sudo env PATH' /tmp/pm2-startup.log; then
    STARTUP_CMD="$(grep 'sudo env PATH' /tmp/pm2-startup.log | head -n 1 | sed 's/^[[:space:]]*//')"
    eval "$STARTUP_CMD" || true
  fi
fi
systemctl daemon-reload 2>/dev/null || true
systemctl enable "pm2-$APP_USER" >/dev/null 2>&1 || true

# ---------------------------------------------------------------------------
# 8. Resumen
# ---------------------------------------------------------------------------
IP_PUBLICA="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}')"

cat <<EOF

============================================================
 ✅ Instalación terminada
============================================================
 Proyecto:  $APP_DIR
 Usuario:   $APP_USER
 IP:        ${IP_PUBLICA:-desconocida}

 Siguientes pasos:
   1) nano $APP_DIR/.env
      Configura OWNER_NUMBER, PAIRING_NUMBER y USE_PAIRING_CODE.

   2) sudo -u $APP_USER pm2 restart knightbot
      (o: cd $APP_DIR && pm2 restart knightbot)

   3) sudo -u $APP_USER pm2 logs knightbot
      Espera el código de vinculación y úsalo en WhatsApp.

   4) bash $APP_DIR/scripts/backup.sh
      Guarda session/ + data/ + .env. Programa un cron diario.
============================================================
EOF

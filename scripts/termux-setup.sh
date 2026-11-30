#!/usr/bin/env bash
# Instalación de Knight Bot en Termux (Android)
# Uso:  bash scripts/termux-setup.sh
set -e

echo "==> Instalando paquetes base de Termux (Node.js, Git, FFmpeg, Python)..."
pkg update -y
pkg install -y nodejs-lts git ffmpeg python
# yt-dlp es el respaldo local de .play. No está en los repos de Termux:
# se instala con pip.
python -m pip install -U yt-dlp || echo "    (no se pudo instalar yt-dlp; .play usará solo las APIs)"

cd "$(dirname "$0")/.."

echo "==> Instalando dependencias de Node..."
# sharp es opcional: si falla en Android, el bot arranca igual.
npm install --legacy-peer-deps --no-audit --no-fund

mkdir -p logs temp tmp

if [ ! -f .env ]; then
  cp .env.example .env
  echo ""
  echo "==> Se creó el archivo .env"
  echo "    Edítalo AHORA con tus datos:  nano .env"
  echo "    (OWNER_NUMBER, PAIRING_NUMBER, BOT_OWNER...)"
  echo ""
fi

echo "==> Instalando pm2 (gestor de procesos)..."
npm install -g pm2

cat <<'EOF'

============================================================
 Instalación terminada.
 Siguientes pasos:
   1) nano .env                 # pon tu número y datos
   2) termux-wake-lock          # evita que Android duerma el bot
   3) pm2 start ecosystem.config.js
   4) pm2 logs knightbot        # ver el código de vinculación
   5) pm2 save                  # guardar para reiniciar al arrancar

 Lee TERMUX.md para la guía completa.
============================================================
EOF

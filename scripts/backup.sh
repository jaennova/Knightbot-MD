#!/usr/bin/env bash
# Respaldo de lo importante: sesión de WhatsApp, datos y configuración.
# Uso: bash scripts/backup.sh
#
# Variables opcionales:
#   DEST=/ruta/donde/guardar   (por defecto: ~/knightbot-backups)
#   KEEP=14                    (cuántos backups conservar)
#
# Restaurar:
#   pm2 stop knightbot
#   tar -xzf ~/knightbot-backups/knightbot-AAAAMMDD-HHMMSS.tar.gz
#   pm2 start knightbot
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

DEST="${DEST:-$HOME/knightbot-backups}"
KEEP="${KEEP:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE="$DEST/knightbot-$STAMP.tar.gz"

mkdir -p "$DEST"
chmod 700 "$DEST" 2>/dev/null || true

PATHS=()
for p in session data .env; do
  [ -e "$p" ] && PATHS+=("$p")
done

if [ "${#PATHS[@]}" -eq 0 ]; then
  echo "❌ No hay nada que respaldar (¿estás dentro del proyecto?)." >&2
  exit 1
fi

# session/ puede estar cambiando mientras se lee; el aviso no invalida la copia.
tar --warning=no-file-changed -czf "$ARCHIVE" "${PATHS[@]}" 2>/dev/null || {
  if [ -f "$ARCHIVE" ]; then
    echo "⚠️  Se guardó el backup con advertencias (archivos en uso)."
  else
    echo "❌ No se pudo crear el backup." >&2
    exit 1
  fi
}

chmod 600 "$ARCHIVE" 2>/dev/null || true

# Rotación: conserva los últimos $KEEP.
if [ "$KEEP" -gt 0 ]; then
  ls -1t "$DEST"/knightbot-*.tar.gz 2>/dev/null | tail -n +$((KEEP + 1)) | xargs -r rm -f
fi

TAMANO="$(du -h "$ARCHIVE" | cut -f1)"
echo "✅ Backup: $ARCHIVE ($TAMANO)"
echo "   Conservando los últimos $KEEP en $DEST"
echo "   ⚠️  Contiene la sesión y .env: no lo compartas."

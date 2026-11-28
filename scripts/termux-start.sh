#!/usr/bin/env bash
# Inicia el bot con pm2 (sin systemd ni paneles externos).
set -e
cd "$(dirname "$0")/.."
termux-wake-lock 2>/dev/null || true
pm2 start ecosystem.config.js
pm2 save
pm2 status

#!/data/data/com.termux/files/usr/bin/sh
# Arranque automático con Termux:Boot.
# Copia este archivo a ~/.termux/boot/ y dale permisos:
#   mkdir -p ~/.termux/boot
#   cp scripts/termux-boot.sh ~/.termux/boot/start-knightbot.sh
#   chmod +x ~/.termux/boot/start-knightbot.sh
# Requiere: app Termux:Boot + haber ejecutado "pm2 save" antes.

termux-wake-lock
cd "$HOME/Knightbot-MD" || exit 1
pm2 resurrect

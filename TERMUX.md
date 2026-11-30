# 📱 Guía: Knight Bot en Termux (Android)

Guía paso a paso para correr el bot 24/7 desde un celular con Termux, usando un
**número dedicado** y **código de emparejamiento**.

---

## 1. Requisitos

- Android 8 o superior (recomendado 10+).
- Termux instalado **desde F-Droid** (la versión de Play Store está abandonada):
  <https://f-droid.org/packages/com.termux/>
- (Opcional pero recomendado) [Termux:Boot](https://f-droid.org/packages/com.termux.boot/)
  para que el bot arranque solo al reiniciar el celular.
- Un número de WhatsApp **dedicado** (chip aparte) ya registrado en la app.
- Conexión a internet estable (WiFi o datos).

> ⚠️ **Importante:** usar el bot puede provocar el baneo del número. Por eso se
> recomienda un número dedicado y no tu número personal.

---

## 2. Instalación

Abre Termux y ejecuta:

```bash
pkg update -y
pkg install -y git
termux-setup-storage        # acepta el permiso
git clone https://github.com/mruniquehacker/Knightbot-MD.git
cd Knightbot-MD
bash scripts/termux-setup.sh
```

El script instala Node.js, Git, FFmpeg, Python, pm2 y `yt-dlp` (vía pip),
y crea el archivo `.env`.

> `yt-dlp` es el respaldo local de `.play` cuando las APIs externas fallan.
> Si no se instaló: `pkg install python && pip install -U yt-dlp`.

> La dependencia `sharp` es **opcional**. Si falla en Android, el bot arranca
> igual; solo los comandos que la usan (`.simage`, `.img-blur`, `.stickercrop`,
> `.stickertelegram`) mostrarán un aviso.

---

## 3. Configurar tu número

```bash
nano .env
```

Edita como mínimo:

```env
OWNER_NUMBER=5491122334455      # tu número, solo dígitos, con código de país
PAIRING_NUMBER=5491122334455    # el número que se vinculará (normalmente el mismo)
USE_PAIRING_CODE=true           # true = código de 8 dígitos, false = QR
BOT_OWNER=Tu Nombre
```

Guarda con `Ctrl+O`, `Enter`, y sal con `Ctrl+X`.

**Formato del número:** código de país + número, sin `+`, sin `0`, sin espacios.
Ejemplos:

| País       | Ejemplo          |
|------------|------------------|
| Argentina  | `5491122334455`  |
| México     | `5215512345678`  |
| España     | `34600123456`    |
| Colombia   | `573001234567`   |
| Perú       | `51987654321`    |

---

## 4. Vincular WhatsApp

```bash
termux-wake-lock
pm2 start ecosystem.config.js
pm2 logs knightbot
```

En los logs aparecerá un código tipo `ABCD-EFGH`. En el celular del número
dedicado:

1. Abre **WhatsApp**.
2. Ve a **Ajustes → Dispositivos vinculados**.
3. Toca **Vincular un dispositivo**.
4. Elige **Vincular con número de teléfono**.
5. Escribe el código de 8 caracteres.

Cuando veas `🤖 Bot Connected Successfully!` ya está en línea.

> Si prefieres QR: pon `USE_PAIRING_CODE=false` en `.env`, reinicia con
> `pm2 restart knightbot` y escanea el QR que aparece en la terminal.

Para salir de los logs sin detener el bot: `Ctrl+C`.

---

## 5. Dejarlo corriendo siempre

```bash
pm2 save          # guarda el proceso
pm2 status        # debe decir "online"
```

### Arranque automático al reiniciar el celular

1. Instala **Termux:Boot** desde F-Droid y ábrela una vez.
2. Ejecuta:

```bash
mkdir -p ~/.termux/boot
cp scripts/termux-boot.sh ~/.termux/boot/start-knightbot.sh
chmod +x ~/.termux/boot/start-knightbot.sh
```

3. En los ajustes de Android, desactiva la optimización de batería para Termux
   (Ajustes → Aplicaciones → Termux → Batería → Sin restricciones).

`termux-wake-lock` (ya incluido) mantiene el proceso despierto.

---

## 6. Usarlo en tus grupos

1. Agrega el número del bot al grupo.
2. Hazlo **administrador** del grupo (necesario para `.tagall`, `.mute`,
   `.kick`, `.promote`, antilink, etc.).
3. Escribe comandos con el prefijo `.`:

| Comando        | Qué hace                                      |
|----------------|-----------------------------------------------|
| `.help`        | Lista de comandos                             |
| `.tagall`      | Menciona a todos los miembros                 |
| `.hidetag`     | Menciona a todos sin mostrar la lista         |
| `.mute` / `.unmute` | Cierra / abre el grupo                   |
| `.kick @user`  | Expulsa a un miembro                          |
| `.promote` / `.demote` | Da / quita admin                     |
| `.warn @user`  | Advierte a un miembro                         |
| `.antilink on` | Borra enlaces de no-admins                    |
| `.sticker`     | Convierte imagen/video en sticker             |
| `.tts texto`   | Texto a voz                                   |
| `.owner`       | Comparte el contacto del dueño                |

En modo `private` (`.mode private`) solo el dueño y los sudo pueden usar
comandos. Con `.mode admin` solo los administradores del grupo pueden usar
comandos; con `.mode public` (por defecto) todos pueden usar los comandos
generales, mientras que los comandos de administración siguen reservados a los
admins del grupo.

---

## 7. Comandos útiles de pm2

```bash
pm2 status                 # estado
pm2 logs knightbot         # logs en vivo
pm2 logs knightbot --lines 100
pm2 restart knightbot      # reiniciar
pm2 stop knightbot         # detener
pm2 delete knightbot       # eliminar de pm2
pm2 monit                  # CPU / RAM en vivo
```

---

## 8. Actualizar el bot

```bash
cd ~/Knightbot-MD
git pull
npm install --legacy-peer-deps --no-audit --no-fund
pm2 restart knightbot
```

Si cambió la sesión o quieres vincular otro número:

```bash
pm2 stop knightbot
rm -rf session
pm2 start ecosystem.config.js
pm2 logs knightbot
```

---

## 9. Problemas comunes

| Problema | Solución |
|----------|----------|
| `command not found: node` | `pkg install nodejs-lts` |
| Error al instalar `sharp` | Es opcional; ignóralo. O prueba `pkg install libvips` y `npm install sharp --build-from-source` |
| `.sticker` o audio fallan | Falta FFmpeg: `pkg install ffmpeg` |
| `.play` no descarga | Ejecuta `npm run test:download` y revisa qué fuente falla. Si yt-dlp no aparece: `pkg install python && pip install -U yt-dlp` |
| El bot se desconecta al bloquear el celular | `termux-wake-lock` y quita la optimización de batería de Termux |
| "Session conflict" / 440 | Hay otra sesión del bot o WhatsApp Web usando la misma cuenta. Cierra la otra instancia |
| "logged out" / 401 | La sesión se cerró desde el celular. `rm -rf session` y vuelve a vincular |
| Código de emparejamiento no aparece | Revisa `pm2 logs knightbot`; verifica que `PAIRING_NUMBER` tenga código de país correcto |
| Número inválido | Usa solo dígitos, con código de país y sin `+` ni `0` inicial |
| Se queda sin RAM | Baja `max_memory_restart` en `ecosystem.config.js` o cierra apps |

---

## 10. Notas de seguridad

- El archivo `session/` contiene tus credenciales de WhatsApp. **No lo subas a
  GitHub ni lo compartas.**
- `.env` también está ignorado por Git.
- Usa el bot solo en tus grupos y con moderación: el spam aumenta el riesgo de
  ban.

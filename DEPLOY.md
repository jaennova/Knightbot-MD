# ☁️ Guía: Knight Bot 24/7 en la nube gratis (2026)

Esta guía explica cómo dejar el bot corriendo **24/7 sin pagar**, qué opciones
gratuitas existen realmente y cuáles conviene evitar. Está pensada para el
Knight Bot de este repositorio (Baileys + Node.js), que necesita:

- Un **proceso vivo** todo el tiempo (no sirve un hosting que "duerme").
- **Disco persistente** para `session/` y `data/` (si se pierde la sesión hay
  que volver a escanear el QR/código).
- Salida a internet (no necesita abrir puertos ni dominio).
- Node.js 20/22 LTS, `ffmpeg`, `git` y, opcionalmente, `yt-dlp`.

> ⚠️ **Aviso:** usar un bot no oficial puede provocar el baneo del número de
> WhatsApp. Usa un **número dedicado**, nunca tu número personal. Esta guía no
> garantiza que Oracle (ni ningún proveedor) mantenga el recurso gratis para
> siempre: los free tiers cambian.

---

## 1. Comparativa rápida (diciembre 2026)

| Opción | Coste real | RAM | Disco persistente | ¿24/7 de verdad? | Tarjeta | Veredicto |
|---|---|---|---|---|---|---|
| **Oracle Cloud Always Free** | $0 dentro de límites | 2 OCPU / 12 GB ARM (o 2 micro AMD de 1 GB) | Sí (200 GB) | Sí | Sí ($1 de retención) | ✅ **Recomendada** |
| Google Cloud e2-micro | IP pública ~$3.65/mes + egreso | 1 GB | Sí (30 GB) | Sí | Sí | ⚠️ Solo si aceptas ~$4/mes |
| Paneles gratuitos (Pterodactyl) | $0 | 512 MB–1 GB | Normalmente sí | "Sí", con colas y caídas | No | ⚠️ Solo para pruebas |
| Serv00 | $0 | 512 MB | Sí (3 GB) | No garantizado | No | ❌ No para un socket 24/7 |
| Casa: PC viejo / Raspberry Pi / Termux | $0 (si ya tienes el equipo) | Variable | Sí | Sí (si hay luz/internet) | No | ✅ Alternativa real |
| VPS barato (Hetzner, Space-Node, Shard) | ~$2–6/mes | 2–4 GB | Sí | Sí | Sí | 💰 Plan B pragmático |

**Por qué no Render, Railway, Koyeb, Fly.io o Cloud Run:** todos duermen o
escalan a cero cuando no hay tráfico HTTP. Un bot de WhatsApp mantiene un
WebSocket abierto y no recibe peticiones HTTP, así que se cae a los pocos
minutos. No son opciones válidas para este bot.

---

## 2. Oracle Cloud Always Free (recomendado)

### 2.1 Qué incluye en 2026

Oracle recortó el free tier ARM el **15 de junio de 2026** (sin anuncio):
antes eran 4 OCPU / 24 GB y ahora son **2 OCPU / 12 GB** en total. Aun así
sigue siendo la mejor opción gratuita para este bot.

- **ARM Ampere A1:** 2 OCPU + 12 GB RAM (1.500 OCPU-horas y 9.000 GB-horas al mes).
- **AMD micro:** hasta 2 VM `VM.Standard.E2.1.Micro` (1/8 OCPU, 1 GB cada una).
- **Almacenamiento:** 200 GB de block volume (incluye el disco de arranque).
- **Salida:** 10 TB/mes.
- **Requisitos:** tarjeta y teléfono para registrarse. Oracle hace una retención
  de $1 que devuelve; no cobra si te quedas dentro de los límites.

### 2.2 Crear la cuenta

1. Entra a <https://www.oracle.com/cloud/free/> y crea la cuenta.
2. Elige bien la **región principal (home region)**: no se puede cambiar después.
   Elige una cercana a ti (por ejemplo São Paulo o Santiago para Sudamérica) y,
   si es posible, con capacidad ARM disponible.
3. Verifica el correo, el teléfono y la tarjeta. La retención de $1 se revierte.

### 2.3 Crear la VM

En la consola: **Compute → Instances → Create instance**.

| Campo | Valor recomendado |
|---|---|
| Name | `knightbot` |
| Image | Ubuntu 24.04 (o 22.04) |
| Shape | **Ampere → VM.Standard.A1.Flex** |
| OCPU / RAM | **2 OCPU / 12 GB** (o 1/6 si quieres dejar espacio a otra VM) |
| Boot volume | 50–100 GB |
| Public IPv4 | Sí (asignación automática) |
| SSH keys | Genera un par y **descarga la clave privada** |

En la **Security List / NSG** de la subred, deja solo la regla de entrada SSH
(puerto 22) y, si puedes, restringida a **tu IP**. El bot no necesita puertos
abiertos: solo sale a internet.

> **Si sale "Out of host capacity":** es normal en ARM. Prueba otra Availability
> Domain, espera unas horas/días y reintenta, o crea una **micro AMD** de 1 GB
> (el bot funciona con swap). La micro AMD es más lenta para stickers/video,
> pero para texto y moderación va bien.

### 2.4 Conectar por SSH

```bash
chmod 600 ~/Descargas/ssh-key-*.key
ssh -i ~/Descargas/ssh-key-*.key ubuntu@IP_PUBLICA
```

### 2.5 Instalar el bot

```bash
sudo apt-get update -y && sudo apt-get install -y git
git clone https://github.com/jaennova/Knightbot-MD.git
cd Knightbot-MD
sudo bash scripts/oracle-setup.sh
```

El script (idempotente) instala Node.js 22, ffmpeg, git, Python, yt-dlp y pm2;
crea swap si hay menos de 2 GB de RAM; instala dependencias; crea `.env`; arranca
el bot con pm2 y lo deja configurado para iniciar al reiniciar la VM.

### 2.6 Configurar `.env`

```bash
nano .env
```

Como mínimo:

```env
OWNER_NUMBER=59170000000       # tu número, solo dígitos, con código de país
PAIRING_NUMBER=59170000000     # número que se vincula (normalmente el mismo)
USE_PAIRING_CODE=true          # true = código de 8 dígitos; false = QR
BOT_OWNER=Tu Nombre
```

Guarda con `Ctrl+O`, `Enter` y sal con `Ctrl+X`.

### 2.7 Vincular WhatsApp

```bash
pm2 logs knightbot
```

Espera el código de emparejamiento (aparece como `Your Pairing Code : XXXX-XXXX`).
En WhatsApp: **Dispositivos vinculados → Vincular dispositivo → Vincular con
número de teléfono** e introduce el código. Cuando veas
`Bot Connected Successfully`, ya está.

### 2.8 Operación diaria

```bash
pm2 status                 # estado
pm2 logs knightbot         # logs en vivo
pm2 restart knightbot      # reiniciar
pm2 stop knightbot         # detener
```

Actualizar el bot:

```bash
cd ~/Knightbot-MD
git pull
npm install --legacy-peer-deps --no-audit --no-fund
pm2 restart knightbot
```

> **Nunca corras dos instancias con la misma sesión.** Si arrancas el bot en
> otro sitio con el mismo `session/`, WhatsApp cierra la conexión por conflicto
> y puede pedir re-vincular.

### 2.9 Respaldos (crítico)

`session/` es lo que evita volver a vincular el número. `data/` guarda warnings,
sudos, operativo, etc. Haz copia diaria:

```bash
cd ~/Knightbot-MD
bash scripts/backup.sh
```

Crea un `.tar.gz` en `~/knightbot-backups/` con `session/`, `data/` y `.env`,
y conserva los últimos 14. Para programarlo:

```bash
crontab -e
```

Añade:

```cron
0 4 * * * cd /home/ubuntu/Knightbot-MD && bash scripts/backup.sh >> logs/backup.log 2>&1
```

Copia los respaldos **fuera de la VM** (tu PC con `scp`, otro disco, rclone a
Oracle Object Storage, etc.). Si Oracle reclama la instancia, con el backup
puedes restaurar en minutos.

Restaurar:

```bash
pm2 stop knightbot
cd ~/Knightbot-MD
tar -xzf ~/knightbot-backups/knightbot-AAAAMMDD-HHMMSS.tar.gz
pm2 start knightbot   # o: pm2 restart knightbot
```

### 2.10 Reclamo por inactividad (importante)

Oracle puede reclamar instancias **Always Free** que considere inactivas. Los
criterios, en una ventana de 7 días, son:

- CPU en el percentil 95 **menor al 20 %**,
- red **menor al 20 %**,
- y en ARM (A1) memoria **menor al 20 %**.

Un bot que solo responde mensajes entra fácilmente en esos umbrales. No hay
forma honesta de garantizar que no lo reclamen. Medidas prácticas:

1. **Mantén respaldos fuera de la VM** (sección anterior).
2. **Actualiza a Pay As You Go** si no te importa dejar la tarjeta: Oracle dice
   que no cobra los recursos Always Free, y muchos usuarios reportan que deja de
   reclamarlos; la documentación no lo garantiza, así que no lo tomes como seguro.
3. Si te reclaman, crea la VM otra vez y restaura el backup. No necesitas volver
   a vincular WhatsApp si conservas `session/`.

### 2.11 Seguridad básica

- Acceso solo con **clave SSH**; desactiva login por contraseña si lo ves activo.
- No abras puertos que no uses (el bot no necesita ninguno de entrada).
- Nunca subas `.env` ni `session/` a GitHub (ya están en `.gitignore`).
- Usa un número dedicado. Si el número se banea, pierdes la sesión.

---

## 3. Alternativa: Google Cloud e2-micro

Google regala **1 VM e2-micro** al mes en `us-west1`, `us-central1` o
`us-east1`, con 30 GB de disco estándar y **1 GB de egreso**. La misma guía de
instalación sirve (Ubuntu + `scripts/oracle-setup.sh`), pero ojo con la letra
pequeña:

- La **IP pública IPv4 se cobra** aparte (~$0.005/hora ≈ **$3.65/mes**). No es
  100 % gratis salvo que uses solo IPv6 (y no siempre es viable).
- **1 GB de salida al mes** es muy poco para un bot que descarga audio/video;
  los excesos se facturan.
- 1 GB de RAM: el script crea swap automáticamente, pero `ffmpeg` y las
  descargas irán lentas.

Si aun así quieres usarlo:

```bash
# En la VM (Ubuntu), igual que en Oracle:
git clone https://github.com/jaennova/Knightbot-MD.git
cd Knightbot-MD
sudo bash scripts/oracle-setup.sh
```

Y configura una **alerta de presupuesto** en GCP para no llevarte sorpresas.

---

## 4. Alternativa: paneles gratuitos (Pterodactyl)

Hay paneles comunitarios que regalan servidores de bots (por ejemplo
**bot-hosting.net**, **Katabump** o **HeavenCloud**). Suelen dar 512 MB–1 GB de
RAM, disco persistente y consola. Sirven para probar, pero:

- Hay colas, reinicios y caídas sin aviso.
- Muchos limitan el tiempo de CPU o borran servidores inactivos.
- El número de WhatsApp puede banearse igual; el panel no te protege.
- Leer bien las reglas: algunos prohíben bots de WhatsApp.

Flujo típico si decides probar:

1. Crea el servidor con egg **Node.js 22**.
2. En la consola: `git clone https://github.com/jaennova/Knightbot-MD.git .`
   (o sube el ZIP por el gestor de archivos).
3. `npm install --legacy-peer-deps`.
4. Crea `.env` con tus datos o define las variables en el panel.
5. Comando de arranque: `node index.js` (o `pm2 start ecosystem.config.js` si
   el panel lo permite). No uses `npm start` si el panel ya inyecta variables.
6. Revisa la consola para el código de vinculación.

---

## 5. Alternativa: en casa (PC viejo, Raspberry Pi o Android)

Si ya tienes el hardware, es la opción más estable y sin letra pequeña:

- **Android:** sigue [TERMUX.md](TERMUX.md).
- **PC viejo / mini PC / Raspberry Pi:** instala Ubuntu Server y usa esta misma
  guía desde la sección 2.5. Necesita estar encendido 24/7 y con buena conexión.
- Abre solo la salida a internet; no hace falta abrir puertos.

---

## 6. Migrar de un host a otro

1. En el host viejo: `pm2 stop knightbot` y `bash scripts/backup.sh`.
2. Copia el `.tar.gz` al host nuevo.
3. Instala el bot allí (`scripts/oracle-setup.sh`).
4. Detén el bot si arrancó, extrae el backup y arranca:
   ```bash
   pm2 stop knightbot
   tar -xzf knightbot-AAAAMMDD-HHMMSS.tar.gz
   pm2 start knightbot
   ```
5. **No enciendas los dos a la vez** con la misma sesión.

---

## 7. Preguntas frecuentes

**¿Cuánta RAM necesita el bot?**
Con 512 MB–1 GB funciona para texto y moderación; con 2 GB o más va cómodo para
stickers, audio y descargas. La VM ARM de Oracle con 12 GB sobra.

**¿Puedo usar mi número personal?**
No es recomendable. Usa un chip dedicado: si WhatsApp banea el número, pierdes
la cuenta y la sesión.

**¿Por qué no Render/Railway/Koyeb?**
Porque apagan el proceso al no recibir tráfico HTTP. El bot necesita un socket
abierto 24/7, no un endpoint web.

**¿Oracle me va a cobrar?**
Si te quedas dentro de los límites Always Free, no. No crees recursos fuera de
la home region ni superes 2 OCPU/12 GB ARM, 200 GB de disco o 10 TB de salida.
Revisa **Billing & Cost Management** y configura alertas.

**¿Y si no consigo capacidad ARM?**
Prueba otra Availability Domain, reintenta más tarde, o usa una micro AMD de
1 GB con swap (el script lo configura). Como última opción, un VPS de ~$3–5/mes
te quita el problema de la capacidad y del reclamo por inactividad.

**¿Merece la pena pagar?**
Si el bot es importante, un VPS pequeño de $2–5/mes es más predecible que
cualquier free tier. Oracle sigue siendo excelente para empezar gratis.

require('dotenv').config();

// Limpia cualquier carácter que no sea dígito (espacios, +, guiones, etc.)
const digitsOnly = (value) => String(value || '').replace(/[^0-9]/g, '');

const env = process.env;

// Número del dueño (obligatorio para comandos de owner). Formato: código de país + número.
const ownerNumber = digitsOnly(env.OWNER_NUMBER || '919876543210');
if (!env.OWNER_NUMBER) {
  console.warn('[config] ⚠️  OWNER_NUMBER no está definido. Copia .env.example a .env y configura tu número.');
}

// Número que se vinculará con el bot. Por defecto, el mismo del dueño.
const pairingNumber = digitsOnly(env.PAIRING_NUMBER || ownerNumber);

// true = código de emparejamiento, false = QR en la terminal
const usePairingCode = String(env.USE_PAIRING_CODE || 'true').toLowerCase() !== 'false';

const settings = {
  packname: env.PACKNAME || '',
  author: env.AUTHOR || '',
  botName: env.BOT_NAME || 'Bot',
  botOwner: env.BOT_OWNER || '', // Tu nombre (opcional)
  ownerNumber, // Sin "+", solo código de país + número
  pairingNumber,
  usePairingCode,
  giphyApiKey: env.GIPHY_API_KEY || 'qnl7ssQChTdPjsKta2Ax2LMaGXz303tq',
  commandMode: (env.COMMAND_MODE || '').toLowerCase(),
  maxStoreMessages: 20,
  storeWriteInterval: 10000,
  // 0 = desactivado. Si se supera, el proceso se reinicia (útil con pm2).
  maxRamMb: Number(env.MAX_RAM_MB || 0),
  description: 'This is a bot for managing group commands and automating tasks.',
  version: '3.0.8',
  updateZipUrl: 'https://github.com/mruniquehacker/Knightbot-MD/archive/refs/heads/main.zip',
  // Media / Knight API (song, video, cards, etc.)
  knightApiUrl: env.KNIGHT_API_URL || 'https://knightbotapi.stream',
  knightApiKey: env.KNIGHT_API_KEY || 'knight',
  mediaApiUrl: env.MEDIA_API_URL || 'https://knightbotapi.stream',
  mediaApiKey: env.MEDIA_API_KEY || 'knight',
  princeApiUrl: env.PRINCE_API_URL || 'https://api.princetechn.com',
  princeApiKey: env.PRINCE_API_KEY || 'prince',
  // Respaldo local para descargas de audio (si está instalado).
  ytdlpPath: env.YTDLP_PATH || 'yt-dlp',
};

module.exports = settings;

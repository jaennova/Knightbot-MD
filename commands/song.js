const axios = require('axios');
const yts = require('yt-search');
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { toAudio } = require('../lib/converter');
const APIs = require('../lib/api');
const settings = require('../settings');

const {
  UA,
  isIpLockedCdn,
  knightSongDownload,
  prexzySongDownload,
} = APIs;

const TEMP_DIR = path.join(__dirname, '../temp');

// Baileys necesita sharp o jimp para generar miniaturas. En Termux sharp
// suele no estar y jimp v1 no es compatible, así que evitamos el intento.
let sharpReady;
function canSendThumbnails() {
  if (sharpReady !== undefined) return sharpReady;
  try {
    require('sharp');
    sharpReady = true;
  } catch {
    sharpReady = false;
  }
  return sharpReady;
}

function extractYouTubeId(input) {
  const text = String(input || '').trim();
  const m =
    text.match(/(?:youtube\.com\/(?:watch\?.*?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i) ||
    text.match(/^([a-zA-Z0-9_-]{11})$/);
  return m?.[1] || null;
}

async function resolveVideoInfo(text) {
  if (/youtube\.com|youtu\.be/i.test(text)) {
    const videoId = extractYouTubeId(text);
    if (videoId) {
      try {
        const info = await yts({ videoId });
        if (info?.videoId || info?.url) {
          return {
            url: info.url || `https://www.youtube.com/watch?v=${videoId}`,
            title: info.title || 'YouTube Audio',
            thumbnail: info.thumbnail || info.image || null,
            timestamp: info.timestamp || info.duration?.timestamp || '—',
          };
        }
      } catch (err) {
        console.log('[song] yts videoId lookup failed:', err?.message || err);
      }
    }
    return { url: text.trim(), title: 'YouTube Audio', thumbnail: null, timestamp: '—' };
  }

  const search = await yts(text);
  if (!search?.videos?.length) return null;
  return search.videos[0];
}

async function fetchAudioBuffer(audioUrl, headers, attempts = 2) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const res = await axios.get(audioUrl, {
        responseType: 'arraybuffer',
        timeout: 120000,
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
        decompress: true,
        validateStatus: (s) => s >= 200 && s < 400,
        headers,
      });
      const buf = Buffer.from(res.data);
      if (buf.length > 0) return buf;
      throw new Error('Empty audio buffer');
    } catch (err) {
      lastError = err;
      const status = err.response?.status;
      if (status === 403 || status === 451) throw err;
      console.log(`[song] file fetch ${attempt}/${attempts}:`, status || err.code || err.message);
      if (attempt < attempts) await APIs.sleep(1200 * attempt);
    }
  }
  throw lastError || new Error('Failed to fetch audio file');
}

function detectAudioFormat(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf.toString('ascii', 4, 8) === 'ftyp') return { name: 'M4A/MP4', ext: 'm4a' };
  if (buf.toString('ascii', 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
    return { name: 'MP3', ext: 'mp3' };
  }
  if (buf.toString('ascii', 0, 4) === 'OggS') return { name: 'OGG/Opus', ext: 'ogg' };
  if (buf.toString('ascii', 0, 4) === 'RIFF') return { name: 'WAV', ext: 'wav' };
  if (buf.readUInt32BE(0) === 0x1a45dfa3) return { name: 'WebM', ext: 'webm' };
  return null;
}

/**
 * Descarga local con yt-dlp. Sirve como respaldo cuando las APIs externas
 * están caídas o bloqueadas para la red del bot.
 * Requiere tener `yt-dlp` instalado (pkg install yt-dlp en Termux).
 */
function ytdlpDownload(url, extraArgs = [], timeoutMs = 150000) {
  return new Promise((resolve, reject) => {
    const bin = settings.ytdlpPath || 'yt-dlp';
    const base = path.join(TEMP_DIR, `ytdlp-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    const args = [
      '-f', 'bestaudio/best',
      '--no-playlist',
      '--no-warnings',
      '--no-progress',
      '--socket-timeout', '20',
      '--extract-audio',
      '--audio-format', 'mp3',
      '--audio-quality', '5',
      ...extraArgs,
      '-o', `${base}.%(ext)s`,
      url,
    ];

    try {
      fs.mkdirSync(TEMP_DIR, { recursive: true });
    } catch (err) {
      return reject(err);
    }

    let child;
    try {
      child = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    } catch (err) {
      return reject(err);
    }

    let stderr = '';
    let settled = false;

    const cleanup = () => {
      try {
        const prefix = path.basename(base);
        for (const file of fs.readdirSync(TEMP_DIR)) {
          if (file.startsWith(prefix)) {
            try { fs.unlinkSync(path.join(TEMP_DIR, file)); } catch {}
          }
        }
      } catch {}
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGKILL'); } catch {}
      cleanup();
      reject(new Error(`yt-dlp timeout after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    child.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk.toString()).slice(-4000);
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      if (err.code === 'ENOENT') {
        reject(new Error('yt-dlp is not installed'));
      } else {
        reject(err);
      }
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      if (code !== 0) {
        const detail = stderr.trim().split('\n').map((l) => l.trim()).filter(Boolean).slice(-5).join(' | ');
        cleanup();
        reject(new Error(`yt-dlp exited with code ${code}${detail ? `: ${detail}` : ''}`));
        return;
      }

      try {
        const file = `${base}.mp3`;
        if (!fs.existsSync(file)) throw new Error('yt-dlp produced no MP3 file');
        const buf = fs.readFileSync(file);
        cleanup();
        if (!buf.length) throw new Error('yt-dlp produced an empty file');
        resolve(buf);
      } catch (err) {
        cleanup();
        reject(err);
      }
    });
  });
}

/**
 * Reintenta yt-dlp con clientes alternativos de YouTube cuando la IP está
 * marcada con "Sign in to confirm you're not a bot".
 */
async function ytdlpDownloadWithFallback(url) {
  const strategies = [
    { name: 'default', args: [] },
    { name: 'android_vr', args: ['--extractor-args', 'youtube:player_client=android_vr'] },
    { name: 'web_embedded', args: ['--extractor-args', 'youtube:player_client=web_embedded'] },
  ];

  let lastError;
  for (const strategy of strategies) {
    try {
      const buffer = await ytdlpDownload(url, strategy.args);
      return { buffer, strategy: strategy.name };
    } catch (err) {
      lastError = err;
      console.log(`[song] yt-dlp (${strategy.name}) failed:`, err.message);
      if (/not installed/i.test(err.message)) break;
      if (!/sign in to confirm|not a bot|403|forbidden/i.test(err.message)) break;
    }
  }
  throw lastError || new Error('yt-dlp failed');
}

let ytdlpAvailable;
function isYtdlpAvailable() {
  if (ytdlpAvailable !== undefined) return ytdlpAvailable;
  try {
    const result = spawnSync(settings.ytdlpPath || 'yt-dlp', ['--version'], {
      encoding: 'utf8',
      timeout: 15000,
    });
    ytdlpAvailable = !result.error && result.status === 0;
  } catch {
    ytdlpAvailable = false;
  }
  return ytdlpAvailable;
}

async function tryYtdlp(videoUrl) {
  console.log('[song] trying local yt-dlp...');
  try {
    const { buffer, strategy } = await ytdlpDownloadWithFallback(videoUrl);
    if (detectAudioFormat(buffer)) {
      console.log(`[song] OK via yt-dlp/${strategy} (${buffer.length} bytes)`);
      return { buffer, title: null, source: `yt-dlp/${strategy}` };
    }
    console.log('[song] yt-dlp returned an unrecognized audio format');
  } catch (err) {
    console.log('[song] yt-dlp failed:', err.message);
    if (/not installed/i.test(err.message)) return { missing: true };
  }
  return null;
}

async function downloadAudio(videoUrl) {
  let ytdlpMissing = false;

  // Si yt-dlp está instalado, es la vía más fiable: descarga directo de
  // YouTube sin depender de APIs de terceros.
  if (isYtdlpAvailable()) {
    const local = await tryYtdlp(videoUrl);
    if (local?.buffer) return local;
    if (local?.missing) ytdlpMissing = true;
  }

  const apiSources = [
    { name: 'Knight API', method: () => knightSongDownload(videoUrl, 1) },
    { name: 'Prexzy', method: () => prexzySongDownload(videoUrl) },
  ];

  for (const source of apiSources) {
    try {
      const audioData = await source.method();
      const audioUrl =
        audioData.download || audioData.audio || audioData.downloadUrl || audioData.dl || audioData.url;

      if (!audioUrl) {
        console.log(`[song] ${source.name} returned no download URL, trying next...`);
        continue;
      }
      if (isIpLockedCdn(audioUrl)) {
        console.log(`[song] ${source.name} gave an IP-locked CDN URL, trying next...`);
        continue;
      }

      const headers = {
        'User-Agent': UA,
        Accept: '*/*',
        'Accept-Encoding': 'identity',
      };
      if (audioData.referer) headers.Referer = audioData.referer;

      try {
        const buffer = await fetchAudioBuffer(audioUrl, headers);
        if (!buffer?.length || !detectAudioFormat(buffer)) {
          console.log(`[song] ${source.name} returned non-audio, trying next...`);
          continue;
        }
        console.log(`[song] OK via ${source.name} (${buffer.length} bytes)`);
        return { buffer, title: audioData.title || null, source: source.name };
      } catch (downloadErr) {
        console.log(
          `[song] download failed from ${source.name}:`,
          downloadErr.response?.status || downloadErr.code || downloadErr.message
        );
      }
    } catch (apiErr) {
      console.log(`[song] ${source.name} API failed:`, apiErr.message);
    }
  }

  // Si yt-dlp no estaba disponible al inicio, no hay nada más que probar.
  if (!isYtdlpAvailable()) {
    ytdlpMissing = true;
  }

  const error = new Error('All download sources failed. The content may be unavailable or blocked.');
  error.ytdlpMissing = ytdlpMissing;
  throw error;
}

async function songCommand(sock, chatId, message) {
  try {
    const raw =
      message.message?.conversation ||
      message.message?.extendedTextMessage?.text ||
      '';
    const text = raw.replace(/^\.(?:play|song|mp3|ytmp3|music)\s*/i, '').trim();

    if (!text) {
      await sock.sendMessage(chatId, { text: 'Uso: .play <nombre de canción o enlace de YouTube>' }, { quoted: message });
      return;
    }

    const video = await resolveVideoInfo(text);
    if (!video?.url) {
      await sock.sendMessage(chatId, { text: 'No encontré resultados.' }, { quoted: message });
      return;
    }

    const caption = `🎵 Descargando: *${video.title || 'Audio de YouTube'}*\n⏱ Duración: ${video.timestamp || '—'}`;
    if (video.thumbnail && /^https?:\/\//i.test(video.thumbnail) && canSendThumbnails()) {
      try {
        await sock.sendMessage(chatId, { image: { url: video.thumbnail }, caption }, { quoted: message });
      } catch (thumbErr) {
        console.log('[song] thumbnail failed:', thumbErr?.message || thumbErr);
        await sock.sendMessage(chatId, { text: caption }, { quoted: message });
      }
    } else {
      await sock.sendMessage(chatId, { text: caption }, { quoted: message });
    }

    const { buffer: audioBuffer, title: apiTitle } = await downloadAudio(video.url);

    const detected = detectAudioFormat(audioBuffer);
    let finalBuffer = audioBuffer;

    if (detected.ext !== 'mp3') {
      finalBuffer = await toAudio(audioBuffer, detected.ext);
      if (!finalBuffer?.length) throw new Error(`Failed to convert ${detected.name} to MP3`);
    }

    await sock.sendMessage(
      chatId,
      {
        audio: finalBuffer,
        mimetype: 'audio/mpeg',
        fileName: `${(apiTitle || video.title || 'song').replace(/[^\w\s-]/g, '')}.mp3`,
        ptt: false,
      },
      { quoted: message }
    );

    // Limpieza de archivos temporales antiguos.
    try {
      if (!fs.existsSync(TEMP_DIR)) return;
      const now = Date.now();
      for (const file of fs.readdirSync(TEMP_DIR)) {
        if (!(file.endsWith('.mp3') || file.endsWith('.m4a') || file.endsWith('.webm') || file.endsWith('.ogg'))) continue;
        const filePath = path.join(TEMP_DIR, file);
        try {
          if (now - fs.statSync(filePath).mtimeMs > 10000) fs.unlinkSync(filePath);
        } catch {}
      }
    } catch {}
  } catch (err) {
    console.error('Error en el comando song:', err);
    let errorMessage = '❌ No se pudo descargar la canción.';
    if (err.ytdlpMissing) {
      errorMessage = '❌ Ninguna fuente funcionó. Instala yt-dlp: pkg install python && pip install -U yt-dlp';
    } else if (err.message?.includes('All download sources failed')) {
      errorMessage = '❌ Todas las fuentes fallaron. El contenido puede no estar disponible o estar bloqueado.';
    } else if (err.message?.includes('blocked') || err.response?.status === 451) {
      errorMessage = '❌ La descarga está bloqueada o no disponible en tu región.';
    } else if (err.message?.includes('yt-dlp')) {
      errorMessage = '❌ Falló la descarga. Revisa los logs del bot para más detalles.';
    }
    await sock.sendMessage(chatId, { text: errorMessage }, { quoted: message });
  }
}

module.exports = songCommand;

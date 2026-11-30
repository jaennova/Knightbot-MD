#!/usr/bin/env node
/**
 * Diagnóstico de descargas de audio para `.play`.
 *
 * Uso:
 *   node scripts/test-download.js
 *   node scripts/test-download.js "https://youtu.be/VIDEO_ID"
 *
 * No envía nada por WhatsApp: solo prueba las fuentes y muestra el resultado.
 */
const axios = require('axios');
const { spawnSync } = require('child_process');
const settings = require('../settings');
const APIs = require('../lib/api');

const TEST_URL = process.argv[2] || 'https://youtu.be/dQw4w9WgXcQ';

async function checkUrl(name, url) {
  if (!url) throw new Error('sin URL de descarga');
  if (APIs.isIpLockedCdn(url)) throw new Error('URL de CDN bloqueada por IP (googlevideo)');

  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 60000,
    maxContentLength: 2 * 1024 * 1024,
    headers: {
      'User-Agent': APIs.UA,
      Range: 'bytes=0-1023',
    },
    validateStatus: (s) => s >= 200 && s < 400,
  });
  const size = Buffer.from(res.data).length;
  if (!size) throw new Error('respuesta vacía');
  return `${size} bytes recibidos`;
}

function checkYtDlp() {
  const bin = settings.ytdlpPath || 'yt-dlp';
  const result = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 15000 });
  if (result.error) {
    if (result.error.code === 'ENOENT') throw new Error('no está instalado');
    throw result.error;
  }
  if (result.status !== 0) throw new Error((result.stderr || '').trim() || `salió con código ${result.status}`);
  return `versión ${(result.stdout || '').trim()}`;
}

(async () => {
  console.log('Video de prueba:', TEST_URL);
  console.log('Knight API:', settings.knightApiUrl || settings.mediaApiUrl);
  console.log('yt-dlp:', settings.ytdlpPath || 'yt-dlp');
  console.log('');

  let ok = 0;

  try {
    const data = await APIs.knightSongDownload(TEST_URL, 2);
    const info = await checkUrl('Knight API', data.download);
    console.log(`✅ Knight API: ${info}`);
    ok++;
  } catch (err) {
    console.log(`❌ Knight API: ${err.message}`);
  }

  try {
    const data = await APIs.prexzySongDownload(TEST_URL);
    const info = await checkUrl('Prexzy', data.download);
    console.log(`✅ Prexzy: ${info}`);
    ok++;
  } catch (err) {
    console.log(`❌ Prexzy: ${err.message}`);
  }

  try {
    console.log(`✅ yt-dlp: ${checkYtDlp()}`);
    ok++;
  } catch (err) {
    console.log(`❌ yt-dlp: ${err.message}`);
  }

  console.log('');
  console.log(ok > 0
    ? `Resultado: ${ok} fuente(s) disponible(s).`
    : 'Resultado: ninguna fuente funciona. Revisa la conexión a internet/DNS del bot.');

  process.exit(ok > 0 ? 0 : 1);
})();

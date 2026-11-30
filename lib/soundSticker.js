/**
 * Stickers con sonido ("sound stickers") para WhatsApp.
 *
 * WhatsApp representa un sticker con audio como:
 *   Message.audioStickerMessage (campo 134, FutureProofMessage)
 *     -> Message.stickerMessage
 *          -> StickerMessage.audioMessage (campo 26, AudioMessage)
 *
 * Baileys rc14 todavía no incluye esos campos en su proto, así que se
 * parchea el encoder en runtime. Basado en la implementación pública de
 * dnuzi y rafaelsupport.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const webp = require('node-webpmux');
const { proto, prepareWAMessageMedia } = require('@whiskeysockets/baileys');
const settings = require('../settings');

const execFileAsync = promisify(execFile);
const TEMP_DIR = path.join(__dirname, '../temp');

const MAX_STICKER_BYTES = 500 * 1024;
const MAX_AUDIO_SECONDS = 10;
const MAX_VIDEO_SECONDS = 5;

function ensureTempDir() {
  if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true });
}

function runFfmpeg(inputBuffer, inExt, outExt, args) {
  ensureTempDir();
  const tag = crypto.randomBytes(6).toString('hex');
  const src = path.join(TEMP_DIR, `saudio_${tag}.${inExt || 'bin'}`);
  const dst = path.join(TEMP_DIR, `saudio_${tag}_out.${outExt}`);

  return new Promise(async (resolve, reject) => {
    try {
      await fs.promises.writeFile(src, inputBuffer);
      const { stderr } = await execFileAsync('ffmpeg', ['-y', '-i', src, ...args, dst], {
        maxBuffer: 32 * 1024 * 1024,
      });
      const data = await fs.promises.readFile(dst);
      resolve({ data, stderr });
    } catch (err) {
      reject(err);
    } finally {
      fs.promises.unlink(src).catch(() => {});
      fs.promises.unlink(dst).catch(() => {});
    }
  });
}

function scaleFilter(size) {
  return (
    `scale=${size}:${size}:force_original_aspect_ratio=decrease,format=rgba,` +
    `pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1`
  );
}

function buildExif(packname, author) {
  const json = {
    'sticker-pack-id': `sound.${crypto.randomBytes(8).toString('hex')}`,
    'sticker-pack-name': packname || settings.packname || '',
    'sticker-pack-publisher': author || settings.author || '',
    emojis: ['🔊'],
  };
  const exifAttr = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57,
    0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
  const exif = Buffer.concat([exifAttr, jsonBuffer]);
  exif.writeUIntLE(jsonBuffer.length, 14, 4);
  return exif;
}

async function addExif(webpBuffer, packname, author) {
  const img = new webp.Image();
  await img.load(webpBuffer);
  img.exif = buildExif(packname, author);
  return img.save(null);
}

async function imageToWebp(buffer, inExt) {
  const { data } = await runFfmpeg(buffer, inExt, 'webp', [
    '-vf', scaleFilter(512),
    '-c:v', 'libwebp',
    '-lossless', '0',
    '-q:v', '80',
    '-compression_level', '6',
    '-preset', 'picture',
    '-an',
  ]);
  return data;
}

async function videoToWebp(buffer, inExt, maxSeconds) {
  const attempts = [
    { fps: 12, quality: 50, size: 512 },
    { fps: 10, quality: 40, size: 512 },
    { fps: 8, quality: 30, size: 512 },
    { fps: 8, quality: 24, size: 384 },
    { fps: 6, quality: 20, size: 320 },
  ];

  let smallest = null;
  for (const attempt of attempts) {
    const { data } = await runFfmpeg(buffer, inExt, 'webp', [
      '-t', String(maxSeconds),
      '-vf', `fps=${attempt.fps},${scaleFilter(attempt.size)}`,
      '-c:v', 'libwebp',
      '-lossless', '0',
      '-compression_level', '6',
      '-q:v', String(attempt.quality),
      '-loop', '0',
      '-preset', 'picture',
      '-an',
    ]);
    if (!smallest || data.length < smallest.length) smallest = data;
    if (data.length <= MAX_STICKER_BYTES) return data;
  }
  return smallest;
}

/**
 * Crea el WebP del sticker.
 * kind: 'image' | 'video' | 'sticker'
 */
async function createSticker(buffer, { kind, mimetype, isAnimated, maxSeconds }) {
  const ext = (mimetype || '').split('/')[1] || 'bin';

  if (kind === 'sticker') {
    if (!/webp/i.test(mimetype || '')) {
      throw new Error('El sticker no es WebP');
    }
    return { buffer: await addExif(buffer, settings.packname, settings.author), animated: Boolean(isAnimated) };
  }

  if (kind === 'image') {
    const webpBuffer = await imageToWebp(buffer, ext);
    return { buffer: await addExif(webpBuffer, settings.packname, settings.author), animated: false };
  }

  if (kind === 'video') {
    const webpBuffer = await videoToWebp(buffer, ext, maxSeconds);
    if (!webpBuffer?.length) throw new Error('No se pudo crear el sticker del video');
    return { buffer: await addExif(webpBuffer, settings.packname, settings.author), animated: true };
  }

  throw new Error(`Tipo de sticker no soportado: ${kind}`);
}

/**
 * Convierte el audio a Ogg/Opus mono 48 kHz y devuelve su duración.
 */
async function createAudio(buffer, mimetype, maxSeconds = MAX_AUDIO_SECONDS) {
  const ext = (mimetype || '').split('/')[1] || 'bin';
  const { data, stderr } = await runFfmpeg(buffer, ext, 'ogg', [
    '-vn',
    '-map', '0:a:0',
    '-t', String(maxSeconds),
    '-af', 'aresample=48000:async=1:first_pts=0',
    '-c:a', 'libopus',
    '-b:a', '48k',
    '-vbr', 'on',
    '-compression_level', '10',
    '-ac', '1',
    '-ar', '48000',
    '-application', 'audio',
    '-avoid_negative_ts', 'make_zero',
    '-f', 'ogg',
  ]);

  if (!data?.length || data.length < 200) {
    throw new Error('El audio está vacío o es demasiado corto');
  }

  const times = [...String(stderr).matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
  const last = times.pop();
  const measured = last ? +last[1] * 3600 + +last[2] * 60 + +last[3] : 0;
  const seconds = Math.max(1, Math.min(maxSeconds, Math.round(measured || maxSeconds)));

  return { data, seconds };
}

/**
 * Sube el audio y devuelve el AudioMessage listo para incrustar.
 */
async function prepareAudioMessage(sock, oggBuffer, seconds) {
  const { audioMessage } = await prepareWAMessageMedia(
    { audio: oggBuffer, mimetype: 'audio/ogg; codecs=opus', ptt: true },
    { upload: sock.waUploadToServer }
  );

  audioMessage.seconds = Math.max(1, Math.min(MAX_AUDIO_SECONDS, Math.round(seconds || 5)));
  audioMessage.ptt = false;
  audioMessage.mimetype = 'audio/ogg; codecs=opus';

  if (!audioMessage.waveform?.length) {
    audioMessage.waveform = Buffer.from(
      Array.from({ length: 64 }, (_, i) => 18 + (oggBuffer[(i * 19 + 7) % oggBuffer.length] % 76))
    );
  }

  return audioMessage;
}

function encodeVarint(value) {
  const bytes = [];
  let v = value >>> 0;
  while (v > 0x7f) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v);
  return Buffer.from(bytes);
}

function lengthDelimited(field, payload) {
  return Buffer.concat([
    encodeVarint((field << 3) | 2),
    encodeVarint(payload.length),
    payload,
  ]);
}

/**
 * Envía el sticker con audio.
 *
 * Estructura esperada por WhatsApp:
 *   Message.field134 (FutureProofMessage)
 *     -> Message.stickerMessage
 *        -> StickerMessage.audioMessage
 *
 * Se conserva stickerMessage en el mensaje original para que la stanza lleve
 * mediatype="sticker"; el encoder lo reemplaza por el campo 134 al serializar.
 */
async function sendSoundSticker(sock, chatId, { stickerBuffer, animated, audioMessage, quoted }) {
  patchProtobuf();

  const prepared = await prepareWAMessageMedia(
    { sticker: stickerBuffer, isAnimated: Boolean(animated) },
    { upload: sock.waUploadToServer }
  );

  const sticker = prepared.stickerMessage;
  sticker.isAnimated = Boolean(animated);
  sticker.stickerSentTs = Date.now();
  sticker.isAvatar = false;
  sticker.isAiSticker = false;
  sticker.isLottie = false;
  sticker.audioMessage = audioMessage;

  if (quoted?.key) {
    sticker.contextInfo = {
      stanzaId: quoted.key.id,
      participant: quoted.key.participant || quoted.participant,
      quotedMessage: quoted.message,
    };
  }

  const message = {
    stickerMessage: sticker,
    messageContextInfo: { messageSecret: crypto.randomBytes(32) },
  };

  return sock.relayMessage(chatId, message, {});
}

function patchProtobuf() {
  const Msg = proto?.Message;
  if (!Msg || Msg.__audioStickerPatched) return;

  const origMsgEncode = Msg.encode;

  Msg.encode = function (message, writer) {
    const sticker = message?.stickerMessage;
    const audio = sticker?.audioMessage;

    if (!sticker || !audio || !Msg.StickerMessage || !Msg.AudioMessage) {
      return origMsgEncode.call(this, message, writer);
    }

    const w = writer || origMsgEncode.call(this, {}, undefined);

    const stickerCopy = { ...sticker };
    delete stickerCopy.audioMessage;

    const stickerBytes = Msg.StickerMessage.encode(stickerCopy).finish();
    const audioBytes = Msg.AudioMessage.encode(audio).finish();

    const stickerWithAudio = Buffer.concat([
      stickerBytes,
      lengthDelimited(26, audioBytes),
    ]);
    const innerMessage = lengthDelimited(26, stickerWithAudio);
    const futureProof = lengthDelimited(1, innerMessage);

    w.uint32((134 << 3) | 2).bytes(futureProof);

    const resto = { ...message };
    delete resto.stickerMessage;
    origMsgEncode.call(this, resto, w);

    return w;
  };

  Msg.__audioStickerPatched = true;
}

module.exports = {
  MAX_STICKER_BYTES,
  MAX_AUDIO_SECONDS,
  MAX_VIDEO_SECONDS,
  createSticker,
  createAudio,
  prepareAudioMessage,
  sendSoundSticker,
  patchProtobuf,
};

/**
 * Verifica que el sticker con audio se serialice con la estructura correcta:
 *   Message.field134 -> Message.stickerMessage -> StickerMessage.audioMessage
 *
 * No envía nada a WhatsApp: usa un upload falso. Requiere ffmpeg.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { proto, prepareWAMessageMedia } = require('@whiskeysockets/baileys');
const {
  createSticker,
  createAudio,
  prepareAudioMessage,
  sendSoundSticker,
} = require('../lib/soundSticker');

function readVarint(buf, pos) {
  let result = 0;
  let shift = 0;
  let b;
  do {
    b = buf[pos++];
    result |= (b & 0x7f) << shift;
    shift += 7;
  } while (b & 0x80);
  return [result >>> 0, pos];
}

function parseFields(buf) {
  const out = [];
  let pos = 0;
  while (pos < buf.length) {
    let tag;
    [tag, pos] = readVarint(buf, pos);
    const field = tag >>> 3;
    const wire = tag & 7;
    if (wire === 2) {
      let len;
      [len, pos] = readVarint(buf, pos);
      out.push({ field, payload: buf.subarray(pos, pos + len) });
      pos += len;
    } else if (wire === 0) {
      let value;
      [value, pos] = readVarint(buf, pos);
      out.push({ field, value });
    } else {
      throw new Error(`Tipo de campo no soportado: ${wire}`);
    }
  }
  return out;
}

function makeTestVideo() {
  const file = path.join(os.tmpdir(), `soundsticker_test_${Date.now()}.mp4`);
  execFileSync('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'color=c=red:s=320x320:d=3',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-shortest',
    file,
  ], { stdio: 'ignore' });
  return file;
}

(async () => {
  const videoPath = makeTestVideo();
  const video = fs.readFileSync(videoPath);
  fs.unlinkSync(videoPath);

  const sticker = await createSticker(video, {
    kind: 'video',
    mimetype: 'video/mp4',
    maxSeconds: 5,
  });
  const audio = await createAudio(video, 'video/mp4', 5);

  const sock = {
    waUploadToServer: async () => ({
      mediaUrl: 'https://mmg.whatsapp.net/fake',
      directPath: '/v/fake',
    }),
    relayMessage: async (_chatId, message) => message,
  };

  const audioMessage = await prepareAudioMessage(sock, audio.data, audio.seconds);
  const sent = await sendSoundSticker(sock, '123@g.us', {
    stickerBuffer: sticker.buffer,
    animated: true,
    audioMessage,
  });

  const top = parseFields(proto.Message.encode(sent).finish());
  const field134 = top.find((f) => f.field === 134);
  if (!field134) throw new Error('Falta el campo 134 (audioStickerMessage)');

  const inner = parseFields(parseFields(field134.payload).find((f) => f.field === 1).payload);
  const stickerField = inner.find((f) => f.field === 26);
  if (!stickerField) throw new Error('Falta el stickerMessage interno');

  const stickerFields = parseFields(stickerField.payload);
  if (!stickerFields.some((f) => f.field === 26)) {
    throw new Error('Falta el audioMessage dentro del StickerMessage');
  }

  const text = proto.Message.encode({ conversation: 'hola' }).finish();
  if (text.length !== 6) throw new Error('Los mensajes de texto se vieron afectados');

  console.log('✅ Estructura de sticker con audio correcta');
  console.log(`   sticker: ${sticker.buffer.length} bytes`);
  console.log(`   audio:   ${audio.data.length} bytes (${audio.seconds}s)`);
})().catch((err) => {
  console.error('❌ Falló la prueba:', err.message);
  process.exit(1);
});

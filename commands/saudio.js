const {
  downloadMediaMessage,
  normalizeMessageContent,
} = require('@whiskeysockets/baileys');
const {
  MAX_AUDIO_SECONDS,
  MAX_VIDEO_SECONDS,
  createSticker,
  createAudio,
  prepareAudioMessage,
  sendSoundSticker,
} = require('../lib/soundSticker');

// Sesiones para combinar imagen + audio (por grupo/usuario).
const sessions = new Map();
const SESSION_TTL_MS = 120000;

function sessionKey(chatId, senderId) {
  return `${chatId}:${senderId}`;
}

function clearSession(key) {
  const session = sessions.get(key);
  if (session?.timer) clearTimeout(session.timer);
  sessions.delete(key);
}

function pickMedia(content) {
  if (!content) return null;
  if (content.videoMessage) {
    return {
      type: 'video',
      mimetype: content.videoMessage.mimetype,
      isAnimated: true,
    };
  }
  if (content.imageMessage) {
    return {
      type: 'image',
      mimetype: content.imageMessage.mimetype,
      isAnimated: false,
    };
  }
  if (content.stickerMessage) {
    return {
      type: 'sticker',
      mimetype: content.stickerMessage.mimetype,
      isAnimated: Boolean(content.stickerMessage.isAnimated),
      isLottie: Boolean(content.stickerMessage.isLottie),
    };
  }
  if (content.audioMessage) {
    return {
      type: 'audio',
      mimetype: content.audioMessage.mimetype,
    };
  }
  return null;
}

function resolveTarget(message, chatId) {
  const content = normalizeMessageContent(message.message);
  const direct = pickMedia(content);
  if (direct) {
    return { ...direct, target: message, direct: true };
  }

  const ctx = content?.extendedTextMessage?.contextInfo;
  if (ctx?.quotedMessage) {
    const quotedContent = normalizeMessageContent(ctx.quotedMessage);
    const quoted = pickMedia(quotedContent);
    if (quoted) {
      return {
        ...quoted,
        target: {
          key: {
            remoteJid: chatId,
            id: ctx.stanzaId,
            participant: ctx.participant,
          },
          message: ctx.quotedMessage,
        },
        direct: false,
      };
    }
  }

  return null;
}

async function downloadTarget(target, sock) {
  return downloadMediaMessage(target.target, 'buffer', {}, {
    logger: sock.logger,
    reuploadRequest: sock.updateMediaMessage,
  });
}

async function sendUsage(sock, chatId, message) {
  await sock.sendMessage(chatId, {
    text:
      '🎧 *Sticker con audio*\n\n' +
      '• Responde a un *video* con *.saudio* → sticker animado con el sonido del video.\n' +
      '• Responde a una *imagen* o *sticker* con *.saudio* y luego responde a un *audio* con *.saudio* → sticker con ese sonido.\n\n' +
      'Límites: audio de hasta 10 s (5 s si viene de un video).\n' +
      'Para cancelar una sesión: *.saudio cancelar*',
  }, { quoted: message });
}

async function saudioCommand(sock, chatId, message) {
  const senderId = message.key.participant || message.key.remoteJid;
  const key = sessionKey(chatId, senderId);

  const text = (
    message.message?.conversation ||
    message.message?.extendedTextMessage?.text ||
    message.message?.imageMessage?.caption ||
    message.message?.videoMessage?.caption ||
    ''
  ).trim().toLowerCase();

  if (text.includes('cancel') || text.includes('cancelar')) {
    clearSession(key);
    await sock.sendMessage(chatId, { text: 'Sesión cancelada.' }, { quoted: message });
    return;
  }

  const target = resolveTarget(message, chatId);
  if (!target) {
    await sendUsage(sock, chatId, message);
    return;
  }

  try {
    // Audio: solo tiene sentido si hay una imagen/sticker esperando.
    if (target.type === 'audio') {
      const session = sessions.get(key);
      if (!session) {
        await sock.sendMessage(chatId, {
          text: 'Primero responde a una imagen o sticker con *.saudio* y luego a un audio.',
        }, { quoted: message });
        return;
      }

      clearSession(key);
      const audioBuffer = await downloadTarget(target, sock);
      const { data, seconds } = await createAudio(audioBuffer, target.mimetype, MAX_AUDIO_SECONDS);
      const audioMessage = await prepareAudioMessage(sock, data, seconds);

      await sendSoundSticker(sock, chatId, {
        stickerBuffer: session.stickerBuffer,
        animated: session.animated,
        audioMessage,
        quoted: message,
      });
      return;
    }

    if (target.type === 'video') {
      const videoBuffer = await downloadTarget(target, sock);
      const sticker = await createSticker(videoBuffer, {
        kind: 'video',
        mimetype: target.mimetype,
        maxSeconds: MAX_VIDEO_SECONDS,
      });
      const { data, seconds } = await createAudio(videoBuffer, target.mimetype, MAX_VIDEO_SECONDS);
      const audioMessage = await prepareAudioMessage(sock, data, seconds);

      await sendSoundSticker(sock, chatId, {
        stickerBuffer: sticker.buffer,
        animated: sticker.animated,
        audioMessage,
        quoted: message,
      });
      return;
    }

    if (target.type === 'sticker' && target.isLottie) {
      await sock.sendMessage(chatId, {
        text: 'Los stickers Lottie no se pueden usar para esto. Prueba con una imagen o un video.',
      }, { quoted: message });
      return;
    }

    // Imagen o sticker: guardamos el sticker y esperamos el audio.
    const mediaBuffer = await downloadTarget(target, sock);
    const sticker = await createSticker(mediaBuffer, {
      kind: target.type,
      mimetype: target.mimetype,
      isAnimated: target.isAnimated,
      maxSeconds: MAX_AUDIO_SECONDS,
    });

    clearSession(key);
    const timer = setTimeout(() => clearSession(key), SESSION_TTL_MS);
    sessions.set(key, {
      stickerBuffer: sticker.buffer,
      animated: sticker.animated,
      timer,
    });

    await sock.sendMessage(chatId, {
      text:
        '✅ Sticker listo.\n\n' +
        'Ahora responde a un *audio* o *nota de voz* con *.saudio* para agregarle el sonido.\n' +
        'Tienes 2 minutos.',
    }, { quoted: message });
  } catch (err) {
    console.error('[saudio] error:', err?.message || err);

    let detail = 'No se pudo crear el sticker con audio.';
    if (/no tiene audio|Stream map|does not contain any stream|Invalid argument/i.test(err.message || '')) {
      detail = 'El video no tiene audio o no se pudo extraer.';
    } else if (/webp|sticker/i.test(err.message || '')) {
      detail = 'No se pudo convertir el sticker.';
    } else if (/audio/i.test(err.message || '')) {
      detail = 'No se pudo procesar el audio.';
    }

    await sock.sendMessage(chatId, { text: `❌ ${detail}` }, { quoted: message });
  }
}

module.exports = saudioCommand;

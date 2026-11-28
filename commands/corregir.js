const { askAI, extractQuotedText } = require('../lib/ai');

async function corregirCommand(sock, chatId, message, rawText) {
    const typed = String(rawText || '').replace(/^\.corregir\s*/i, '').trim();
    const original = typed || extractQuotedText(message);

    if (!original) {
        await sock.sendMessage(chatId, {
            text: 'Uso: `.corregir <texto>` o responde a un mensaje con `.corregir`.',
        }, { quoted: message });
        return;
    }

    await sock.sendMessage(chatId, { react: { text: '✍️', key: message.key } }).catch(() => {});

    try {
        const answer = await askAI(
            `Corrige la ortografía, gramática y puntuación del siguiente texto en español. Devuelve exactamente este formato:\n\n✅ *Texto corregido:*\n<texto corregido>\n\n📝 *Cambios importantes:*\n<explicación breve o "Ninguno">\n\nTexto original:\n${original}`,
            { usePersonality: false }
        );

        await sock.sendMessage(chatId, { text: answer }, { quoted: message });
    } catch (err) {
        console.error('[corregir]', err?.message || err);
        await sock.sendMessage(chatId, {
            text: '❌ No pude corregir el texto. Intenta de nuevo en un rato.',
        }, { quoted: message });
    }
}

module.exports = corregirCommand;

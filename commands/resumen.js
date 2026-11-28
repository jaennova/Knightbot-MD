const { askAI } = require('../lib/ai');
const { getRecent } = require('../lib/history');

const lastUse = new Map();

async function resumenCommand(sock, chatId, message, senderId) {
    if (!chatId.endsWith('@g.us')) {
        await sock.sendMessage(chatId, { text: 'Este comando solo funciona en grupos.' }, { quoted: message });
        return;
    }

    const now = Date.now();
    if (now - (lastUse.get(chatId) || 0) < 60000) {
        await sock.sendMessage(chatId, { text: '⏳ Espera un minuto antes de pedir otro resumen.' }, { quoted: message });
        return;
    }

    const text = message.message?.conversation || message.message?.extendedTextMessage?.text || '';
    const requested = parseInt(text.trim().split(/\s+/)[1], 10);
    const count = Number.isFinite(requested) ? Math.min(Math.max(requested, 10), 100) : 50;

    const history = getRecent(chatId, count);
    if (history.length < 5) {
        await sock.sendMessage(chatId, {
            text: '📝 Todavía no hay suficientes mensajes para resumir. Hablen un poco más y vuelvan a intentarlo.',
        }, { quoted: message });
        return;
    }

    lastUse.set(chatId, now);

    const transcript = history
        .map((entry) => `${entry.senderName || 'Miembro'}: ${entry.text}`)
        .join('\n');

    await sock.sendMessage(chatId, { react: { text: '📝', key: message.key } }).catch(() => {});

    try {
        const answer = await askAI(
            `Eres un asistente que resume conversaciones de WhatsApp. Resume la siguiente conversación en español, en 5 a 8 viñetas claras. Incluye los temas principales, decisiones, bromas internas y pendientes. No inventes nada que no esté en el texto.\n\nConversación:\n${transcript}`,
            { chatId, usePersonality: false }
        );

        await sock.sendMessage(chatId, {
            text: `📝 *Resumen del grupo*\n\n${answer}`,
        }, { quoted: message });
    } catch (err) {
        console.error('[resumen]', err?.message || err);
        await sock.sendMessage(chatId, {
            text: '❌ No pude generar el resumen. Intenta de nuevo en un rato.',
        }, { quoted: message });
    }
}

module.exports = resumenCommand;

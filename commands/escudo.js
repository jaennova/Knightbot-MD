const { lidToMention } = require('../lib/jidHelper');
const { setShield, getStats } = require('../lib/operativo');

const SHIELD_MS = 2 * 60 * 60 * 1000; // 2 horas de inmunidad
const COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 horas para volver a usarlo

function mentionOf(jid) {
    const mention = lidToMention([jid]);
    return {
        text: mention.text || `@${String(jid || '').split('@')[0].split(':')[0]}`,
        mentions: mention.mentions && mention.mentions.length ? mention.mentions : [jid].filter(Boolean),
    };
}

function minutesLeft(ms) {
    return Math.max(1, Math.ceil(ms / 60000));
}

async function escudoCommand(sock, chatId, message, senderId) {
    if (!chatId.endsWith('@g.us')) {
        await sock.sendMessage(chatId, { text: 'Este comando solo funciona en grupos.' }, { quoted: message });
        return;
    }

    const text = message.message?.conversation || message.message?.extendedTextMessage?.text || '';
    const arg = (text.trim().split(/\s+/)[1] || '').toLowerCase();
    const stats = getStats(chatId, senderId);
    const now = Date.now();
    const tag = mentionOf(senderId);

    if (arg === 'estado' || arg === 'status') {
        if (stats.shieldUntil > now) {
            await sock.sendMessage(chatId, {
                text: `🛡️ ${tag.text} tiene escudo por ${minutesLeft(stats.shieldUntil - now)} min más.`,
                mentions: tag.mentions,
            }, { quoted: message });
        } else if (stats.shieldUsedAt && now - stats.shieldUsedAt < COOLDOWN_MS) {
            const wait = COOLDOWN_MS - (now - stats.shieldUsedAt);
            await sock.sendMessage(chatId, {
                text: `🛡️ ${tag.text} no tiene escudo. Puede activarlo en ${minutesLeft(wait)} min.`,
                mentions: tag.mentions,
            }, { quoted: message });
        } else {
            await sock.sendMessage(chatId, {
                text: `🛡️ ${tag.text} no tiene escudo. Usa *.escudo* para activarlo.`,
                mentions: tag.mentions,
            }, { quoted: message });
        }
        return;
    }

    if (stats.shieldUntil > now) {
        await sock.sendMessage(chatId, {
            text: `🛡️ Ya tienes escudo. Te quedan ${minutesLeft(stats.shieldUntil - now)} min.`,
        }, { quoted: message });
        return;
    }

    if (stats.shieldUsedAt && now - stats.shieldUsedAt < COOLDOWN_MS) {
        const wait = COOLDOWN_MS - (now - stats.shieldUsedAt);
        await sock.sendMessage(chatId, {
            text: `⏳ Tu escudo se recarga en ${minutesLeft(wait)} min.`,
        }, { quoted: message });
        return;
    }

    setShield(chatId, senderId, SHIELD_MS);

    await sock.sendMessage(chatId, {
        text: `🛡️ ${tag.text} activó escudo por 2 horas.\n\nNo puede salir en *.bolivianos* ni en *.ruleta*.`,
        mentions: tag.mentions,
    }, { quoted: message });
}

module.exports = escudoCommand;

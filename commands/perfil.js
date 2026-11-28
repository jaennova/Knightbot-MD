const fs = require('fs');
const path = require('path');
const { lidToMention, buildComparableIds } = require('../lib/jidHelper');
const { getStats, numericId } = require('../lib/operativo');

const COUNT_PATH = path.join(__dirname, '..', 'data', 'messageCount.json');

function mentionOf(jid) {
    const mention = lidToMention([jid]);
    return {
        text: mention.text || `@${numericId(jid)}`,
        mentions: mention.mentions && mention.mentions.length ? mention.mentions : [jid].filter(Boolean),
    };
}

function loadMessageCounts() {
    try {
        if (!fs.existsSync(COUNT_PATH)) return {};
        return JSON.parse(fs.readFileSync(COUNT_PATH, 'utf8')) || {};
    } catch (err) {
        console.error('[perfil] no se pudo leer messageCount.json:', err.message);
        return {};
    }
}

function countFor(counts, jid) {
    if (!counts || !jid) return 0;
    if (counts[jid] != null) return counts[jid];

    for (const variant of buildComparableIds(jid)) {
        if (counts[variant] != null) return counts[variant];
    }

    const target = numericId(jid);
    for (const [key, value] of Object.entries(counts)) {
        if (numericId(key) === target) return value;
    }
    return 0;
}

function levelOf(messages) {
    if (messages >= 2500) return '👑 Leyenda';
    if (messages >= 1000) return '⭐ Veterano';
    if (messages >= 500) return '🔥 Activo';
    if (messages >= 200) return '🗣️ Hablador';
    if (messages >= 50) return '💬 Charlatán';
    return '🐣 Novato';
}

function minutesLeft(ms) {
    return Math.max(1, Math.ceil(ms / 60000));
}

async function perfilCommand(sock, chatId, message, senderId) {
    if (!chatId.endsWith('@g.us')) {
        await sock.sendMessage(chatId, { text: 'Este comando solo funciona en grupos.' }, { quoted: message });
        return;
    }

    const context = message.message?.extendedTextMessage?.contextInfo;
    const target = context?.mentionedJid?.[0] || context?.participant || senderId;

    const stats = getStats(chatId, target);
    const counts = loadMessageCounts()[chatId] || {};
    const messages = countFor(counts, target);
    const tag = mentionOf(target);
    const now = Date.now();

    let shieldText = 'ninguno';
    if (stats.shieldUntil > now) {
        shieldText = `activo (${minutesLeft(stats.shieldUntil - now)} min)`;
    } else if (stats.shieldUsedAt && now - stats.shieldUsedAt < 6 * 60 * 60 * 1000) {
        shieldText = `recargando (${minutesLeft(6 * 60 * 60 * 1000 - (now - stats.shieldUsedAt))} min)`;
    }

    const text = [
        '👤 *Perfil* 👤',
        '',
        tag.text,
        `📨 Mensajes: ${messages}`,
        `🏅 Nivel: ${levelOf(messages)}`,
        `🧹 Eliminado en operativos: ${stats.kicked || 0}`,
        `💥 Eliminaciones hechas: ${stats.kicks || 0}`,
        `🛡️ Escudo: ${shieldText}`,
    ].join('\n');

    await sock.sendMessage(chatId, { text, mentions: tag.mentions }, { quoted: message });
}

module.exports = perfilCommand;

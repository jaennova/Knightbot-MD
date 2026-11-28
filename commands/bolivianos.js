const { delay } = require('@whiskeysockets/baileys');
const { lidToMention } = require('../lib/jidHelper');

// Anti-spam: un uso cada 15 s por grupo
const lastUse = new Map();

async function bolivianosCommand(sock, chatId, message) {
    if (!chatId.endsWith('@g.us')) {
        await sock.sendMessage(chatId, { text: 'Este comando solo funciona en grupos.' }, { quoted: message });
        return;
    }

    const now = Date.now();
    if (now - (lastUse.get(chatId) || 0) < 15000) {
        await sock.sendMessage(chatId, { text: '⏳ Espera unos segundos antes de volver a usar el comando.' }, { quoted: message });
        return;
    }
    lastUse.set(chatId, now);

    const text = message.message?.conversation || message.message?.extendedTextMessage?.text || '';
    let amount = parseInt(text.trim().split(/\s+/)[1], 10);
    if (!Number.isFinite(amount) || amount < 1) amount = 1;
    amount = Math.min(amount, 10);

    let participants = [];
    try {
        const metadata = await sock.groupMetadata(chatId);
        participants = (metadata.participants || [])
            .map((p) => p.phoneNumber || p.id || p.lid)
            .filter(Boolean);
    } catch { }

    if (!participants.length) {
        await sock.sendMessage(chatId, { text: 'No pude leer los miembros del grupo. 🤔' }, { quoted: message });
        return;
    }

    const shuffled = [...participants].sort(() => Math.random() - 0.5);
    const chosen = shuffled.slice(0, Math.min(amount, shuffled.length));

    const mentions = [];
    const tags = [];
    for (const jid of chosen) {
        const mention = lidToMention([jid]);
        const mentionJid = mention.jid || jid;
        const display = mention.number || String(mentionJid).split('@')[0].split(':')[0];
        tags.push(`@${display}`);
        for (const m of (mention.mentions.length ? mention.mentions : [mentionJid])) {
            if (!mentions.includes(m)) mentions.push(m);
        }
    }

    await sock.sendMessage(chatId, {
        text: `🧹 *Operativo boliviano* 🧹\n\nBuscando ${chosen.length} boliviano(s) al azar...`
    }, { quoted: message });

    await delay(1500);

    await sock.sendMessage(chatId, {
        text: `🎯 Seleccionados: ${tags.join(', ')}\n\n😂 Era broma. Nadie fue eliminado del grupo.`,
        mentions
    });
}

module.exports = bolivianosCommand;

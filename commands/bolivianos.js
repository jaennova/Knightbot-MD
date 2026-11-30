const { delay } = require('@whiskeysockets/baileys');
const isAdmin = require('../lib/isAdmin');
const { lidToMention, buildComparableIds } = require('../lib/jidHelper');
const { numericId, getShieldedNumerics, recordKick, topKicked } = require('../lib/operativo');

// Anti-spam: un uso cada 30 s por grupo
const lastUse = new Map();

function mentionOf(jid) {
    const mention = lidToMention([jid]);
    return {
        text: mention.text || `@${numericId(jid)}`,
        mentions: mention.mentions && mention.mentions.length ? mention.mentions : [jid].filter(Boolean),
    };
}

async function showRanking(sock, chatId, message) {
    const top = topKicked(chatId, 10);

    if (!top.length) {
        await sock.sendMessage(chatId, {
            text: '🏆 Todavía no hay eliminados. Estrena el operativo con *.bolivianos*.',
        }, { quoted: message });
        return;
    }

    const mentions = [];
    const lines = top.map((entry, index) => {
        const tag = mentionOf(entry.jid);
        for (const mention of tag.mentions) {
            if (!mentions.includes(mention)) mentions.push(mention);
        }
        const veces = entry.kicked === 1 ? 'vez' : 'veces';
        return `${index + 1}. ${tag.text} — ${entry.kicked} ${veces}`;
    });

    await sock.sendMessage(chatId, {
        text: `🏆 *Ranking del operativo* 🏆\n\n${lines.join('\n')}`,
        mentions,
    }, { quoted: message });
}

async function bolivianosCommand(sock, chatId, message) {
    if (!chatId.endsWith('@g.us')) {
        await sock.sendMessage(chatId, { text: 'Este comando solo funciona en grupos.' }, { quoted: message });
        return;
    }

    const text = message.message?.conversation || message.message?.extendedTextMessage?.text || '';
    const parts = text.trim().split(/\s+/);
    const subcommand = (parts[1] || '').toLowerCase();

    if (['top', 'ranking', 'lista'].includes(subcommand)) {
        await showRanking(sock, chatId, message);
        return;
    }

    const senderId = message.key.participant || message.key.remoteJid;

    const { isSenderAdmin, isBotAdmin } = await isAdmin(sock, chatId, senderId);
    if (!isBotAdmin) {
        await sock.sendMessage(chatId, { text: '⚠️ Necesito ser administrador del grupo para poder eliminar miembros.' }, { quoted: message });
        return;
    }
    if (!message.key.fromMe && !isSenderAdmin) {
        await sock.sendMessage(chatId, { text: '⚠️ Solo los administradores del grupo pueden usar este comando.' }, { quoted: message });
        return;
    }

    const now = Date.now();
    if (now - (lastUse.get(chatId) || 0) < 30000) {
        await sock.sendMessage(chatId, { text: '⏳ Espera unos segundos antes de volver a usarlo.' }, { quoted: message });
        return;
    }
    lastUse.set(chatId, now);

    let amount = parseInt(parts[1], 10);
    if (!Number.isFinite(amount) || amount < 1) amount = 1;
    amount = Math.min(amount, 10);

    let metadata;
    try {
        metadata = await sock.groupMetadata(chatId);
    } catch {
        await sock.sendMessage(chatId, { text: 'No pude leer los miembros del grupo. 🤔' }, { quoted: message });
        return;
    }

    const participants = metadata.participants || [];
    const botNumber = numericId(sock.user?.id);
    const botLid = numericId(sock.user?.lid);
    const senderNumber = numericId(senderId);
    const shielded = getShieldedNumerics(chatId);

    // No se eliminan admins, ni el bot, ni quien ejecuta el comando, ni quien tiene escudo.
    const candidates = participants.filter((p) => {
        if (p.admin === 'admin' || p.admin === 'superadmin') return false;

        const ids = [p.id, p.lid, p.phoneNumber].filter(Boolean);
        const numerics = new Set();
        for (const jid of ids) {
            numerics.add(numericId(jid));
            for (const variant of buildComparableIds(jid)) numerics.add(numericId(variant));
        }

        if (numerics.has(botNumber) || numerics.has(botLid) || numerics.has(senderNumber)) return false;
        for (const id of numerics) {
            if (shielded.has(id)) return false;
        }

        // Solo bolivianos: el número debe empezar con 591
        const isBolivian = [...numerics].some(id => String(id).startsWith('591'));
        if (!isBolivian) return false;

        return true;
    });

    if (!candidates.length) {
        await sock.sendMessage(chatId, { text: 'No hay bolivianos disponibles para el operativo. 🇧🇴😅' }, { quoted: message });
        return;
    }

    const shuffled = [...candidates].sort(() => Math.random() - 0.5);
    const chosen = shuffled.slice(0, Math.min(amount, shuffled.length));

    const tags = [];
    const mentions = [];
    for (const p of chosen) {
        const tag = mentionOf(p.phoneNumber || p.id || p.lid);
        tags.push(tag.text);
        for (const mention of tag.mentions) {
            if (!mentions.includes(mention)) mentions.push(mention);
        }
    }

    await sock.sendMessage(chatId, {
        text: `🧹 *Operativo boliviano* 🧹\n\nEliminando ${chosen.length} boliviano(s) al azar...\n\n🎯 ${tags.join(', ')}`,
        mentions,
    }, { quoted: message });

    await delay(2000);

    const removed = [];
    for (const p of chosen) {
        const jid = p.id || p.phoneNumber || p.lid;
        try {
            await sock.groupParticipantsUpdate(chatId, [jid], 'remove');
            removed.push(jid);
        } catch (err) {
            console.error('[bolivianos] no se pudo eliminar', jid, err?.message || err);
        }
    }

    if (removed.length) {
        recordKick(chatId, senderId, removed);
    }
}

module.exports = bolivianosCommand;

const { delay } = require('@whiskeysockets/baileys');
const isAdmin = require('../lib/isAdmin');
const { lidToMention, buildComparableIds } = require('../lib/jidHelper');
const { numericId, getShieldedNumerics, recordKick } = require('../lib/operativo');

// Anti-spam: un uso cada 30 s por grupo
const lastUse = new Map();

function mentionOf(jid) {
    const mention = lidToMention([jid]);
    return {
        text: mention.text || `@${numericId(jid)}`,
        mentions: mention.mentions && mention.mentions.length ? mention.mentions : [jid].filter(Boolean),
    };
}

async function ruletaCommand(sock, chatId, message, senderId) {
    if (!chatId.endsWith('@g.us')) {
        await sock.sendMessage(chatId, { text: 'Este comando solo funciona en grupos.' }, { quoted: message });
        return;
    }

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
        return true;
    });

    if (!candidates.length) {
        await sock.sendMessage(chatId, { text: 'No hay candidatos disponibles (solo quedan admins, el bot o gente con escudo). 😅' }, { quoted: message });
        return;
    }

    const victim = candidates[Math.floor(Math.random() * candidates.length)];
    const victimJid = victim.id || victim.phoneNumber || victim.lid;
    const tag = mentionOf(victimJid);

    await sock.sendMessage(chatId, {
        text: '🎰 *Ruleta* 🎰\n\nGirando...',
    }, { quoted: message });

    await delay(2000);

    await sock.sendMessage(chatId, {
        text: `🎯 ${tag.text}`,
        mentions: tag.mentions,
    });

    await delay(1000);

    try {
        await sock.groupParticipantsUpdate(chatId, [victimJid], 'remove');
        recordKick(chatId, senderId, [victimJid]);
    } catch (err) {
        console.error('[ruleta] no se pudo eliminar', victimJid, err?.message || err);
        await sock.sendMessage(chatId, { text: '❌ La ruleta falló. ¿Sigue siendo admin el bot?' });
    }
}

module.exports = ruletaCommand;

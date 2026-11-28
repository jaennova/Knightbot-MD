const { delay } = require('@whiskeysockets/baileys');
const isAdmin = require('../lib/isAdmin');

// Anti-spam: un uso cada 30 s por grupo
const lastUse = new Map();

function numericId(jid) {
    return String(jid || '').split('@')[0].split(':')[0];
}

async function bolivianosCommand(sock, chatId, message) {
    if (!chatId.endsWith('@g.us')) {
        await sock.sendMessage(chatId, { text: 'Este comando solo funciona en grupos.' }, { quoted: message });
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

    const text = message.message?.conversation || message.message?.extendedTextMessage?.text || '';
    let amount = parseInt(text.trim().split(/\s+/)[1], 10);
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

    // No se eliminan admins, ni el bot, ni quien ejecuta el comando.
    const candidates = participants.filter((p) => {
        if (p.admin === 'admin' || p.admin === 'superadmin') return false;
        const ids = [p.id, p.lid, p.phoneNumber].filter(Boolean).map(numericId);
        if (ids.some((id) => id === botNumber || id === botLid || id === senderNumber)) return false;
        return true;
    });

    if (!candidates.length) {
        await sock.sendMessage(chatId, { text: 'No hay candidatos disponibles (solo quedan admins o el bot). 😅' }, { quoted: message });
        return;
    }

    const shuffled = [...candidates].sort(() => Math.random() - 0.5);
    const chosen = shuffled.slice(0, Math.min(amount, shuffled.length));

    const tags = chosen.map((p) => `@${numericId(p.phoneNumber || p.id || p.lid)}`).join(', ');

    await sock.sendMessage(chatId, {
        text: `🧹 *Operativo boliviano* 🧹\n\nEliminando ${chosen.length} boliviano(s) al azar...\n\n🎯 ${tags}\n\n(después los pueden volver a agregar 😂)`,
        mentions: chosen.map((p) => p.phoneNumber || p.id || p.lid).filter(Boolean)
    }, { quoted: message });

    await delay(2000);

    const removed = [];
    const failed = [];
    for (const p of chosen) {
        const jid = p.id || p.phoneNumber || p.lid;
        try {
            await sock.groupParticipantsUpdate(chatId, [jid], 'remove');
            removed.push(p);
        } catch (err) {
            console.error('[bolivianos] no se pudo eliminar', jid, err?.message || err);
            failed.push(p);
        }
    }

    const removedTags = removed.map((p) => `@${numericId(p.phoneNumber || p.id || p.lid)}`).join(', ');

    if (removed.length) {
        await sock.sendMessage(chatId, {
            text: `✅ Eliminados ${removed.length}: ${removedTags}\n\nQue vuelvan cuando quieran 😂`,
            mentions: removed.map((p) => p.phoneNumber || p.id || p.lid).filter(Boolean)
        });
    } else {
        await sock.sendMessage(chatId, { text: '❌ No se pudo eliminar a nadie. ¿Sigue siendo admin el bot?' });
    }

    if (failed.length) {
        console.log(`[bolivianos] ${failed.length} no se pudieron eliminar`);
    }
}

module.exports = bolivianosCommand;

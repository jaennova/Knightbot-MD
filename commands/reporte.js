const lastUse = new Map();

function mentionTag(jid) {
    return `@${String(jid || '').split('@')[0].split(':')[0]}`;
}

async function reporteCommand(sock, chatId, message, rawText, senderId) {
    if (!chatId.endsWith('@g.us')) {
        await sock.sendMessage(chatId, { text: 'Este comando solo funciona en grupos.' }, { quoted: message });
        return;
    }

    const context = message.message?.extendedTextMessage?.contextInfo;
    const target = context?.mentionedJid?.[0] || context?.participant;

    if (!target) {
        await sock.sendMessage(chatId, {
            text: 'Uso: `.reporte @usuario motivo` o responde a un mensaje con `.reporte motivo`.',
        }, { quoted: message });
        return;
    }

    const now = Date.now();
    if (now - (lastUse.get(`${chatId}:${senderId}`) || 0) < 30000) {
        await sock.sendMessage(chatId, { text: '⏳ Ya enviaste un reporte hace poco. Espera unos segundos.' }, { quoted: message });
        return;
    }
    lastUse.set(`${chatId}:${senderId}`, now);

    const reason = String(rawText || '')
        .replace(/^\.reporte\s*/i, '')
        .replace(/@\d+/g, '')
        .trim() || 'Sin motivo especificado';

    let admins = [];
    try {
        const metadata = await sock.groupMetadata(chatId);
        admins = (metadata.participants || [])
            .filter((p) => p.admin === 'admin' || p.admin === 'superadmin')
            .map((p) => p.id)
            .filter(Boolean);
    } catch (err) {
        console.error('[reporte] no se pudo leer el grupo:', err?.message || err);
    }

    const mentions = [];
    for (const jid of [target, senderId, ...admins]) {
        if (jid && !mentions.includes(jid)) mentions.push(jid);
    }

    const adminLine = admins.length
        ? admins.map(mentionTag).join(', ')
        : 'No hay administradores disponibles.';

    await sock.sendMessage(chatId, {
        text: [
            '🚨 *Reporte* 🚨',
            '',
            `👤 Reportado: ${mentionTag(target)}`,
            `📝 Motivo: ${reason}`,
            `🙋 Reportado por: ${mentionTag(senderId)}`,
            `👮 Admins: ${adminLine}`,
        ].join('\n'),
        mentions,
    }, { quoted: message });
}

module.exports = reporteCommand;

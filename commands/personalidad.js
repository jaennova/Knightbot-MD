const isAdmin = require('../lib/isAdmin');
const { PERSONALITIES, getPersonality, setPersonality } = require('../lib/ai');

function normalize(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function listOptions() {
    return Object.entries(PERSONALITIES)
        .map(([key, value]) => `• *${key}* — ${value.label}`)
        .join('\n');
}

async function personalidadCommand(sock, chatId, message, rawText, senderId) {
    if (!chatId.endsWith('@g.us')) {
        await sock.sendMessage(chatId, { text: 'Este comando solo funciona en grupos.' }, { quoted: message });
        return;
    }

    const { isSenderAdmin, isBotAdmin } = await isAdmin(sock, chatId, senderId);
    if (!isBotAdmin) {
        await sock.sendMessage(chatId, { text: '⚠️ Necesito ser administrador del grupo para cambiar la personalidad.' }, { quoted: message });
        return;
    }
    if (!message.key.fromMe && !isSenderAdmin) {
        await sock.sendMessage(chatId, { text: '⚠️ Solo los administradores pueden cambiar la personalidad del bot.' }, { quoted: message });
        return;
    }

    const arg = normalize(String(rawText || '').replace(/^\.personalidad\s*/i, ''));
    const current = getPersonality(chatId);

    if (!arg) {
        await sock.sendMessage(chatId, {
            text: `🎭 *Personalidad del bot*\nActual: *${PERSONALITIES[current].label}*\n\nOpciones:\n${listOptions()}\n\nUso: \`.personalidad <opción>\``,
        }, { quoted: message });
        return;
    }

    if (!setPersonality(chatId, arg)) {
        await sock.sendMessage(chatId, {
            text: `❌ Opción inválida.\n\nOpciones:\n${listOptions()}`,
        }, { quoted: message });
        return;
    }

    await sock.sendMessage(chatId, {
        text: `✅ Personalidad cambiada a *${PERSONALITIES[arg].label}* para este grupo.`,
    }, { quoted: message });
}

module.exports = personalidadCommand;

const fs = require('fs');
const path = require('path');
const isAdmin = require('../lib/isAdmin');

const DATA_PATH = path.join(__dirname, '..', 'data', 'rules.json');

function loadAll() {
    try {
        if (!fs.existsSync(DATA_PATH)) return {};
        const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
        return data && typeof data === 'object' ? data : {};
    } catch (err) {
        console.error('[reglas] no se pudo leer rules.json:', err.message);
        return {};
    }
}

function saveAll(data) {
    try {
        fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });
        fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2));
        return true;
    } catch (err) {
        console.error('[reglas] no se pudo guardar rules.json:', err.message);
        return false;
    }
}

function mentionTag(jid) {
    return `@${String(jid || '').split('@')[0].split(':')[0]}`;
}

async function reglasCommand(sock, chatId, message, rawText, senderId) {
    if (!chatId.endsWith('@g.us')) {
        await sock.sendMessage(chatId, { text: 'Este comando solo funciona en grupos.' }, { quoted: message });
        return;
    }

    const data = loadAll();
    const stored = data[chatId];
    const rest = String(rawText || '').replace(/^\.reglas\s*/i, '').trim();
    const lower = rest.toLowerCase();

    if (!rest) {
        if (!stored || !stored.text) {
            await sock.sendMessage(chatId, {
                text: '📜 *Reglas del grupo*\n\nNo hay reglas configuradas.\nUn admin puede usar: `.reglas set <texto>`',
            }, { quoted: message });
            return;
        }

        const mentions = stored.updatedBy ? [stored.updatedBy] : [];
        await sock.sendMessage(chatId, {
            text: `📜 *Reglas del grupo*\n\n${stored.text}${stored.updatedBy ? `\n\n> Actualizadas por ${mentionTag(stored.updatedBy)}` : ''}`,
            mentions,
        }, { quoted: message });
        return;
    }

    if (lower === 'help' || lower === 'ayuda') {
        await sock.sendMessage(chatId, {
            text: '📜 *Reglas*\n\n`.reglas` — ver reglas\n`.reglas set <texto>` — guardar reglas (admin)\n`.reglas del` — borrar reglas (admin)',
        }, { quoted: message });
        return;
    }

    const { isSenderAdmin, isBotAdmin } = await isAdmin(sock, chatId, senderId);
    if (!isBotAdmin) {
        await sock.sendMessage(chatId, { text: '⚠️ Necesito ser administrador del grupo.' }, { quoted: message });
        return;
    }
    if (!message.key.fromMe && !isSenderAdmin) {
        await sock.sendMessage(chatId, { text: '⚠️ Solo los administradores pueden cambiar las reglas.' }, { quoted: message });
        return;
    }

    if (lower === 'del' || lower === 'borrar') {
        delete data[chatId];
        saveAll(data);
        await sock.sendMessage(chatId, { text: '🗑️ Reglas del grupo borradas.' }, { quoted: message });
        return;
    }

    if (!lower.startsWith('set ') && lower !== 'set') {
        await sock.sendMessage(chatId, {
            text: 'Uso: `.reglas set <texto>`\nPuedes usar varias líneas.',
        }, { quoted: message });
        return;
    }

    const text = rest.slice(3).trim();
    if (!text) {
        await sock.sendMessage(chatId, {
            text: '⚠️ Escribe las reglas después de `set`.\nEjemplo: `.reglas set 1. Respeto\n2. No spam`',
        }, { quoted: message });
        return;
    }

    if (text.length > 2000) {
        await sock.sendMessage(chatId, { text: '⚠️ Las reglas son demasiado largas (máximo 2000 caracteres).' }, { quoted: message });
        return;
    }

    data[chatId] = {
        text,
        updatedAt: Date.now(),
        updatedBy: senderId,
    };
    saveAll(data);

    await sock.sendMessage(chatId, {
        text: `✅ Reglas guardadas.\n\n📜 *Reglas del grupo*\n\n${text}`,
    }, { quoted: message });
}

module.exports = reglasCommand;

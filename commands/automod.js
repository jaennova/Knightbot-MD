const fs = require('fs');
const path = require('path');
const isAdmin = require('../lib/isAdmin');

const DATA_PATH = path.join(__dirname, '..', 'data', 'automod.json');

const floodMap = new Map();
const lastWarning = new Map();

let cache = null;

function defaultGroup() {
    return {
        antiflood: { enabled: false, limit: 5, windowMs: 10000 },
        antisticker: { enabled: false },
        antimedia: { enabled: false },
    };
}

function loadAll() {
    if (cache) return cache;
    try {
        if (!fs.existsSync(DATA_PATH)) {
            cache = { groups: {} };
            return cache;
        }
        const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
        cache = data && typeof data === 'object' ? data : { groups: {} };
        if (!cache.groups) cache.groups = {};
        return cache;
    } catch (err) {
        console.error('[automod] no se pudo leer automod.json:', err.message);
        cache = { groups: {} };
        return cache;
    }
}

function saveAll(data) {
    cache = data;
    try {
        fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });
        fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2));
        return true;
    } catch (err) {
        console.error('[automod] no se pudo guardar automod.json:', err.message);
        return false;
    }
}

function getConfig(chatId) {
    const data = loadAll();
    const base = defaultGroup();
    const stored = data.groups[chatId] || {};
    return {
        antiflood: { ...base.antiflood, ...(stored.antiflood || {}) },
        antisticker: { ...base.antisticker, ...(stored.antisticker || {}) },
        antimedia: { ...base.antimedia, ...(stored.antimedia || {}) },
    };
}

function saveConfig(chatId, config) {
    const data = loadAll();
    data.groups[chatId] = config;
    saveAll(data);
}

function textOf(message) {
    return (
        message?.message?.conversation ||
        message?.message?.extendedTextMessage?.text ||
        message?.message?.imageMessage?.caption ||
        message?.message?.videoMessage?.caption ||
        ''
    );
}

function isSticker(message) {
    return !!message?.message?.stickerMessage;
}

function isMedia(message) {
    return !!(message?.message?.imageMessage || message?.message?.videoMessage);
}

async function deleteAndWarn(sock, chatId, message, senderId, kind) {
    try {
        const { isSenderAdmin } = await isAdmin(sock, chatId, senderId);
        if (isSenderAdmin) return false;
    } catch {
        // Si falla la comprobación, mejor no borrar.
        return false;
    }

    try {
        await sock.sendMessage(chatId, { delete: message.key });
    } catch (err) {
        console.error('[automod] no se pudo borrar el mensaje:', err?.message || err);
        return false;
    }

    const key = `${chatId}:${senderId}:${kind}`;
    const now = Date.now();
    if (now - (lastWarning.get(key) || 0) > 15000) {
        lastWarning.set(key, now);

        const warnings = {
            sticker: '⚠️ @{user}, los stickers están desactivados en este grupo.',
            media: '⚠️ @{user}, las imágenes y videos están desactivados en este grupo.',
            flood: '⚠️ @{user}, baja el ritmo: estás haciendo spam.',
        };

        const mention = senderId;
        const display = String(senderId || '').split('@')[0].split(':')[0];
        await sock.sendMessage(chatId, {
            text: warnings[kind].replace('{user}', display),
            mentions: [mention],
        }).catch(() => {});
    }

    return true;
}

async function handleAutomod(sock, message, chatId, senderId, userMessage) {
    if (!chatId.endsWith('@g.us')) return false;
    if (message.key.fromMe) return false;

    const config = getConfig(chatId);
    const active = config.antiflood.enabled || config.antisticker.enabled || config.antimedia.enabled;
    if (!active) return false;

    if (config.antisticker.enabled && isSticker(message)) {
        return deleteAndWarn(sock, chatId, message, senderId, 'sticker');
    }

    if (config.antimedia.enabled && isMedia(message)) {
        return deleteAndWarn(sock, chatId, message, senderId, 'media');
    }

    if (config.antiflood.enabled) {
        const text = textOf(message);
        if (!text || text.startsWith('.')) return false;

        const key = `${chatId}:${senderId}`;
        const now = Date.now();
        const windowMs = Math.max(3000, Number(config.antiflood.windowMs) || 10000);
        const limit = Math.max(2, Number(config.antiflood.limit) || 5);

        const timestamps = (floodMap.get(key) || []).filter((t) => now - t < windowMs);
        timestamps.push(now);
        floodMap.set(key, timestamps);

        if (timestamps.length <= limit) return false;
        return deleteAndWarn(sock, chatId, message, senderId, 'flood');
    }

    return false;
}

function statusText(config) {
    const flood = config.antiflood;
    return [
        '🛡️ *Automoderación*',
        '',
        `• Antiflood: ${flood.enabled ? `ON (${flood.limit} msgs / ${Math.round(flood.windowMs / 1000)} s)` : 'OFF'}`,
        `• Antisticker: ${config.antisticker.enabled ? 'ON' : 'OFF'}`,
        `• Antimedia: ${config.antimedia.enabled ? 'ON' : 'OFF'}`,
        '',
        '*Uso:*',
        '`.antiflood on|off|<n>`',
        '`.antisticker on|off`',
        '`.antimedia on|off`',
    ].join('\n');
}

async function automodCommand(sock, chatId, message, userMessage, senderId) {
    if (!chatId.endsWith('@g.us')) {
        await sock.sendMessage(chatId, { text: 'Este comando solo funciona en grupos.' }, { quoted: message });
        return;
    }

    const { isSenderAdmin, isBotAdmin } = await isAdmin(sock, chatId, senderId);
    if (!isBotAdmin) {
        await sock.sendMessage(chatId, { text: '⚠️ Necesito ser administrador para borrar mensajes.' }, { quoted: message });
        return;
    }
    if (!message.key.fromMe && !isSenderAdmin) {
        await sock.sendMessage(chatId, { text: '⚠️ Solo los administradores pueden configurar la automoderación.' }, { quoted: message });
        return;
    }

    const parts = String(userMessage || '').trim().split(/\s+/);
    const command = (parts[0] || '').replace(/^\./, '').toLowerCase();
    const arg = (parts[1] || '').toLowerCase();
    const config = getConfig(chatId);

    if (command === 'automod' || !['antiflood', 'antisticker', 'antimedia'].includes(command)) {
        await sock.sendMessage(chatId, { text: statusText(config) }, { quoted: message });
        return;
    }

    if (command === 'antiflood') {
        if (arg === 'on') {
            config.antiflood.enabled = true;
        } else if (arg === 'off') {
            config.antiflood.enabled = false;
        } else if (/^\d+$/.test(arg)) {
            config.antiflood.limit = Math.min(Math.max(parseInt(arg, 10), 2), 20);
            config.antiflood.enabled = true;
        } else {
            await sock.sendMessage(chatId, {
                text: `🌊 *Antiflood:* ${config.antiflood.enabled ? `ON (${config.antiflood.limit} msgs / ${Math.round(config.antiflood.windowMs / 1000)} s)` : 'OFF'}\n\nUso: \`.antiflood on|off|<n>\``,
            }, { quoted: message });
            return;
        }
        saveConfig(chatId, config);
        await sock.sendMessage(chatId, {
            text: `🌊 Antiflood ${config.antiflood.enabled ? `activado (${config.antiflood.limit} mensajes en ${Math.round(config.antiflood.windowMs / 1000)} s)` : 'desactivado'}.`,
        }, { quoted: message });
        return;
    }

    if (command === 'antisticker') {
        if (arg === 'on') config.antisticker.enabled = true;
        else if (arg === 'off') config.antisticker.enabled = false;
        else {
            await sock.sendMessage(chatId, {
                text: `🧩 *Antisticker:* ${config.antisticker.enabled ? 'ON' : 'OFF'}\n\nUso: \`.antisticker on|off\``,
            }, { quoted: message });
            return;
        }
        saveConfig(chatId, config);
        await sock.sendMessage(chatId, {
            text: `🧩 Antisticker ${config.antisticker.enabled ? 'activado' : 'desactivado'}.`,
        }, { quoted: message });
        return;
    }

    if (command === 'antimedia') {
        if (arg === 'on') config.antimedia.enabled = true;
        else if (arg === 'off') config.antimedia.enabled = false;
        else {
            await sock.sendMessage(chatId, {
                text: `🖼️ *Antimedia:* ${config.antimedia.enabled ? 'ON' : 'OFF'}\n\nUso: \`.antimedia on|off\``,
            }, { quoted: message });
            return;
        }
        saveConfig(chatId, config);
        await sock.sendMessage(chatId, {
            text: `🖼️ Antimedia ${config.antimedia.enabled ? 'activado' : 'desactivado'}.`,
        }, { quoted: message });
    }
}

module.exports = {
    automodCommand,
    handleAutomod,
};

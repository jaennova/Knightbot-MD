const fs = require('fs');
const path = require('path');
const isAdmin = require('../lib/isAdmin');

const DATA_PATH = path.join(__dirname, '..', 'data', 'autoresponder.json');
const MAX_ENTRIES = 30;
const replyCooldown = new Map();

function emptyData() {
    return { groups: {} };
}

function loadAll() {
    try {
        if (!fs.existsSync(DATA_PATH)) return emptyData();
        const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
        if (!data || typeof data !== 'object') return emptyData();
        if (!data.groups) data.groups = {};
        return data;
    } catch (err) {
        console.error('[autoresponder] no se pudo leer autoresponder.json:', err.message);
        return emptyData();
    }
}

function saveAll(data) {
    try {
        fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });
        fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2));
        return true;
    } catch (err) {
        console.error('[autoresponder] no se pudo guardar autoresponder.json:', err.message);
        return false;
    }
}

function getGroup(data, chatId) {
    if (!data.groups[chatId]) {
        data.groups[chatId] = { enabled: true, entries: [] };
    }
    if (!Array.isArray(data.groups[chatId].entries)) {
        data.groups[chatId].entries = [];
    }
    return data.groups[chatId];
}

function normalizeKeyword(value) {
    return String(value || '').trim().toLowerCase();
}

function matchesKeyword(text, keyword) {
    const haystack = String(text || '').toLowerCase();
    const needle = String(keyword || '').toLowerCase();
    if (!haystack || !needle) return false;

    if (needle.includes(' ')) return haystack.includes(needle);

    const index = haystack.indexOf(needle);
    if (index === -1) return false;

    const isWordChar = (char) => /[a-z0-9áéíóúüñ]/i.test(char || '');
    const before = index === 0 ? '' : haystack[index - 1];
    const after = index + needle.length >= haystack.length ? '' : haystack[index + needle.length];
    return !isWordChar(before) && !isWordChar(after);
}

function mentionTag(jid) {
    return `@${String(jid || '').split('@')[0].split(':')[0]}`;
}

async function autoresponderCommand(sock, chatId, message, rawText, userMessage, senderId) {
    if (!chatId.endsWith('@g.us')) {
        await sock.sendMessage(chatId, { text: 'Este comando solo funciona en grupos.' }, { quoted: message });
        return;
    }

    const { isSenderAdmin } = await isAdmin(sock, chatId, senderId);
    if (!message.key.fromMe && !isSenderAdmin) {
        await sock.sendMessage(chatId, { text: '⚠️ Solo los administradores pueden configurar las respuestas automáticas.' }, { quoted: message });
        return;
    }

    const data = loadAll();
    const group = getGroup(data, chatId);
    const rest = String(rawText || '').replace(/^\.autoresponder\s*/i, '').trim();
    const firstSpace = rest.indexOf(' ');
    const sub = (firstSpace === -1 ? rest : rest.slice(0, firstSpace)).toLowerCase();
    const payload = firstSpace === -1 ? '' : rest.slice(firstSpace + 1).trim();

    const usage = [
        '🤖 *Respuestas automáticas*',
        '',
        '`.autoresponder add hola | Hola 👋`',
        '`.autoresponder del hola`',
        '`.autoresponder list`',
        '`.autoresponder on` / `.autoresponder off`',
        '`.autoresponder clear`',
        '',
        'Puedes usar `{user}` en la respuesta para mencionar a quien escribió.',
    ].join('\n');

    if (!sub) {
        await sock.sendMessage(chatId, {
            text: `${usage}\n\nEstado: ${group.enabled ? 'ON' : 'OFF'} — ${group.entries.length} respuesta(s).`,
        }, { quoted: message });
        return;
    }

    if (sub === 'on' || sub === 'off') {
        group.enabled = sub === 'on';
        saveAll(data);
        await sock.sendMessage(chatId, {
            text: `✅ Respuestas automáticas ${group.enabled ? 'activadas' : 'desactivadas'}.`,
        }, { quoted: message });
        return;
    }

    if (sub === 'list' || sub === 'lista') {
        if (!group.entries.length) {
            await sock.sendMessage(chatId, { text: '📭 No hay respuestas automáticas configuradas.' }, { quoted: message });
            return;
        }

        const lines = group.entries.map((entry, index) => {
            const response = entry.response.length > 80 ? `${entry.response.slice(0, 80)}…` : entry.response;
            return `${index + 1}. *${entry.keyword}* → ${response}`;
        });

        await sock.sendMessage(chatId, {
            text: `🤖 *Respuestas automáticas* (${group.enabled ? 'ON' : 'OFF'})\n\n${lines.join('\n')}`,
        }, { quoted: message });
        return;
    }

    if (sub === 'clear' || sub === 'limpiar') {
        group.entries = [];
        saveAll(data);
        await sock.sendMessage(chatId, { text: '🗑️ Todas las respuestas automáticas fueron borradas.' }, { quoted: message });
        return;
    }

    if (sub === 'del' || sub === 'delete' || sub === 'borrar') {
        const keyword = normalizeKeyword(payload);
        if (!keyword) {
            await sock.sendMessage(chatId, { text: 'Uso: `.autoresponder del <palabra>`' }, { quoted: message });
            return;
        }

        const before = group.entries.length;
        group.entries = group.entries.filter((entry) => normalizeKeyword(entry.keyword) !== keyword);
        saveAll(data);

        await sock.sendMessage(chatId, {
            text: group.entries.length < before
                ? `🗑️ Respuesta para *${keyword}* eliminada.`
                : `⚠️ No encontré una respuesta para *${keyword}*.`,
        }, { quoted: message });
        return;
    }

    if (sub === 'add' || sub === 'agregar') {
        const separator = payload.indexOf('|');
        if (separator === -1) {
            await sock.sendMessage(chatId, {
                text: 'Uso: `.autoresponder add <palabra> | <respuesta>`\nEjemplo: `.autoresponder add buenos días | Buenos días ☀️`',
            }, { quoted: message });
            return;
        }

        const keyword = payload.slice(0, separator).trim();
        const response = payload.slice(separator + 1).trim();

        if (!keyword || !response) {
            await sock.sendMessage(chatId, { text: '⚠️ La palabra y la respuesta no pueden estar vacías.' }, { quoted: message });
            return;
        }
        if (keyword.length > 50) {
            await sock.sendMessage(chatId, { text: '⚠️ La palabra es demasiado larga (máximo 50 caracteres).' }, { quoted: message });
            return;
        }
        if (response.length > 500) {
            await sock.sendMessage(chatId, { text: '⚠️ La respuesta es demasiado larga (máximo 500 caracteres).' }, { quoted: message });
            return;
        }

        const normalized = normalizeKeyword(keyword);
        const existing = group.entries.find((entry) => normalizeKeyword(entry.keyword) === normalized);

        if (existing) {
            existing.response = response;
            existing.by = senderId;
            existing.at = Date.now();
        } else {
            if (group.entries.length >= MAX_ENTRIES) {
                await sock.sendMessage(chatId, { text: `⚠️ Límite alcanzado (${MAX_ENTRIES} respuestas). Borra alguna primero.` }, { quoted: message });
                return;
            }
            group.entries.push({
                keyword,
                response,
                by: senderId,
                at: Date.now(),
            });
        }

        saveAll(data);
        await sock.sendMessage(chatId, {
            text: `✅ Respuesta guardada: *${keyword}* → ${response}`,
        }, { quoted: message });
        return;
    }

    await sock.sendMessage(chatId, { text: usage }, { quoted: message });
}

async function handleAutoresponder(sock, chatId, message, userMessage, senderId) {
    if (!chatId.endsWith('@g.us')) return false;
    if (message.key.fromMe) return false;

    const text = String(userMessage || '').trim();
    if (!text || text.startsWith('.')) return false;

    const data = loadAll();
    const group = data.groups[chatId];
    if (!group || !group.enabled || !Array.isArray(group.entries) || !group.entries.length) return false;

    const entry = group.entries.find((item) => matchesKeyword(text, item.keyword));
    if (!entry) return false;

    const cooldownKey = `${chatId}:${senderId}:${normalizeKeyword(entry.keyword)}`;
    const now = Date.now();
    if (now - (replyCooldown.get(cooldownKey) || 0) < 8000) return true;
    replyCooldown.set(cooldownKey, now);

    const mention = [senderId].filter(Boolean);
    const response = entry.response.replace(/\{user\}/g, mentionTag(senderId));

    await sock.sendMessage(chatId, {
        text: response,
        mentions: response.includes(mentionTag(senderId)) ? mention : [],
    });

    return true;
}

module.exports = {
    autoresponderCommand,
    handleAutoresponder,
};

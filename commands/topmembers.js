const fs = require('fs');
const path = require('path');

const dataFilePath = path.join(__dirname, '..', 'data', 'messageCount.json');

// ─── In-memory cache ──────────────────────────────────────────────────────────
// Loaded once at startup; flushed to disk every 30 seconds (non-blocking).
// This eliminates synchronous readFileSync/writeFileSync on every message,
// which was freezing the event loop in large groups (600+ members).

let _cache = null;        // { [groupId]: { [userId]: count, mode?, ... } }
let _dirty = false;       // true when cache has unsaved changes

function _ensureLoaded() {
    if (_cache !== null) return;
    try {
        if (fs.existsSync(dataFilePath)) {
            _cache = JSON.parse(fs.readFileSync(dataFilePath, 'utf8'));
        }
    } catch (e) {
        console.warn('[topmembers] Failed to load messageCount.json:', e.message);
    }
    if (!_cache || typeof _cache !== 'object') _cache = {};
}

// Flush in-memory state to disk asynchronously (fire-and-forget).
function flushMessageCounts() {
    if (!_dirty || !_cache) return;
    _dirty = false;
    const json = JSON.stringify(_cache, null, 2);
    fs.writeFile(dataFilePath, json, (err) => {
        if (err) console.warn('[topmembers] Failed to flush messageCount.json:', err.message);
    });
}

// Periodic flush every 30 seconds — no blocking I/O per message.
setInterval(flushMessageCounts, 30_000).unref();

// Also flush on clean exit so counts aren't lost.
process.once('exit', () => {
    if (_dirty && _cache) {
        try { fs.writeFileSync(dataFilePath, JSON.stringify(_cache, null, 2)); } catch {}
    }
});

// ─── Public API ───────────────────────────────────────────────────────────────

function incrementMessageCount(groupId, userId) {
    _ensureLoaded();
    if (!_cache[groupId]) _cache[groupId] = {};
    _cache[groupId][userId] = (_cache[groupId][userId] || 0) + 1;
    _dirty = true;
}

// Used by the .mode command in main.js — read/write the 'mode' key
// that lives in the same JSON file without touching the in-memory counter.
// We proxy through the cache so we're always consistent.
function readModeFromCache() {
    _ensureLoaded();
    return _cache;
}

function topMembers(sock, chatId, isGroup) {
    if (!isGroup) {
        sock.sendMessage(chatId, { text: 'Este comando solo está disponible en chats de grupo.' });
        return;
    }

    _ensureLoaded();
    const groupCounts = _cache[chatId] || {};

    // Filter out non-numeric keys like 'mode', 'isPublic', etc.
    const sortedMembers = Object.entries(groupCounts)
        .filter(([k]) => k.includes('@'))
        .sort(([, a], [, b]) => b - a)
        .slice(0, 5);

    if (sortedMembers.length === 0) {
        sock.sendMessage(chatId, { text: 'Aún no hay actividad de mensajes registrada.' });
        return;
    }

    let message = '🏆 Top Members Based on Message Count:\n\n';
    sortedMembers.forEach(([userId, count], index) => {
        message += `${index + 1}. @${userId.split('@')[0]} - ${count} messages\n`;
    });

    sock.sendMessage(chatId, { text: message, mentions: sortedMembers.map(([userId]) => userId) });
}

module.exports = { incrementMessageCount, topMembers, flushMessageCounts };

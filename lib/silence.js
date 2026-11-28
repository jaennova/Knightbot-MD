const fs = require('fs');
const path = require('path');

const DATA_PATH = path.join(__dirname, '..', 'data', 'silence.json');
const RETRY_MS = 10 * 60 * 1000;

let cache = null;
let timer = null;
let activeSock = null;
let ticking = false;

function emptyData() {
    return { groups: {} };
}

function loadAll() {
    if (cache) return cache;
    try {
        if (!fs.existsSync(DATA_PATH)) {
            cache = emptyData();
            return cache;
        }
        const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
        cache = data && typeof data === 'object' ? data : emptyData();
        if (!cache.groups) cache.groups = {};
        return cache;
    } catch (err) {
        console.error('[silencio] no se pudo leer silence.json:', err.message);
        cache = emptyData();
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
        console.error('[silencio] no se pudo guardar silence.json:', err.message);
        return false;
    }
}

function parseTime(value) {
    const match = String(value || '').match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (!match) return null;
    return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
}

function isWithin(start, end, nowMinutes) {
    if (start === end) return false;
    if (start < end) return nowMinutes >= start && nowMinutes < end;
    return nowMinutes >= start || nowMinutes < end;
}

function getConfig(chatId) {
    const data = loadAll();
    return data.groups[chatId] || null;
}

function setConfig(chatId, config) {
    const data = loadAll();
    data.groups[chatId] = config;
    saveAll(data);
    return config;
}

function removeConfig(chatId) {
    const data = loadAll();
    if (data.groups[chatId]) {
        delete data.groups[chatId];
        saveAll(data);
    }
}

async function tick() {
    if (ticking || !activeSock) return;
    ticking = true;

    try {
        const data = loadAll();
        const now = new Date();
        const nowMinutes = now.getHours() * 60 + now.getMinutes();
        let changed = false;

        for (const [chatId, config] of Object.entries(data.groups)) {
            if (!config || !config.enabled) continue;

            const start = parseTime(config.start);
            const end = parseTime(config.end);
            if (start === null || end === null) continue;

            const shouldClose = isWithin(start, end, nowMinutes);
            if (shouldClose === !!config.closed) continue;
            if (config.lastAttempt && Date.now() - config.lastAttempt < RETRY_MS) continue;

            try {
                await activeSock.groupSettingUpdate(chatId, shouldClose ? 'announcement' : 'not_announcement');
                config.closed = shouldClose;
                config.lastAttempt = Date.now();
                changed = true;

                await activeSock.sendMessage(chatId, {
                    text: shouldClose
                        ? '🔇 *Grupo cerrado automáticamente.*\nSolo los administradores pueden escribir. Se abrirá a la hora configurada.'
                        : '🔊 *Grupo abierto automáticamente.*\nYa pueden escribir todos.',
                }).catch(() => {});
            } catch (err) {
                config.lastAttempt = Date.now();
                changed = true;
                console.error('[silencio] no se pudo cambiar el grupo', chatId, err?.message || err);
            }
        }

        if (changed) saveAll(data);
    } finally {
        ticking = false;
    }
}

function startSilenceScheduler(sock) {
    activeSock = sock;
    if (timer) return;

    timer = setInterval(() => {
        tick().catch((err) => console.error('[silencio] tick error:', err?.message || err));
    }, 60 * 1000);

    setTimeout(() => {
        tick().catch((err) => console.error('[silencio] tick error:', err?.message || err));
    }, 15000);
}

module.exports = {
    parseTime,
    isWithin,
    getConfig,
    setConfig,
    removeConfig,
    startSilenceScheduler,
    tick,
};

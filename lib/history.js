// Historial corto en memoria para .resumen.
// No se guarda en disco: se reinicia con el bot.

const MAX_PER_GROUP = 150;

const store = new Map();

function recordMessage(chatId, senderId, text, senderName) {
    if (!chatId || !text) return;

    const clean = String(text).trim();
    if (!clean || clean.startsWith('.')) return;

    const list = store.get(chatId) || [];
    list.push({
        sender: senderId,
        senderName: senderName || String(senderId || '').split('@')[0].split(':')[0],
        text: clean.slice(0, 300),
        at: Date.now(),
    });

    if (list.length > MAX_PER_GROUP) {
        list.splice(0, list.length - MAX_PER_GROUP);
    }

    store.set(chatId, list);
}

function getRecent(chatId, limit = 60) {
    const list = store.get(chatId) || [];
    return list.slice(-Math.max(1, limit));
}

function clearHistory(chatId) {
    store.delete(chatId);
}

module.exports = {
    recordMessage,
    getRecent,
    clearHistory,
};

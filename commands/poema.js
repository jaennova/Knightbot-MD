const { askAI } = require('../lib/ai');

async function poemaCommand(sock, chatId, message, rawText) {
    const topic = String(rawText || '').replace(/^\.poema\s*/i, '').trim();

    if (!topic) {
        await sock.sendMessage(chatId, {
            text: 'Uso: `.poema <tema>`\nEjemplo: `.poema el operativo boliviano`',
        }, { quoted: message });
        return;
    }

    await sock.sendMessage(chatId, { react: { text: '🪶', key: message.key } }).catch(() => {});

    try {
        const answer = await askAI(
            `Escribe un poema breve en español (8 a 12 versos) sobre: "${topic}". Ponle un título creativo. Usa un tono ingenioso y evita clichés.`,
            { chatId }
        );

        await sock.sendMessage(chatId, { text: `🪶 *Poema*\n\n${answer}` }, { quoted: message });
    } catch (err) {
        console.error('[poema]', err?.message || err);
        await sock.sendMessage(chatId, { text: '❌ No pude crear el poema. Intenta de nuevo.' }, { quoted: message });
    }
}

module.exports = poemaCommand;

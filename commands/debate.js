const { askAI } = require('../lib/ai');

const lastUse = new Map();

async function debateCommand(sock, chatId, message, rawText) {
    const topic = String(rawText || '').replace(/^\.debate\s*/i, '').trim();

    if (!topic) {
        await sock.sendMessage(chatId, {
            text: 'Uso: `.debate <tema>`\nEjemplo: `.debate los bolivianos tienen razón`',
        }, { quoted: message });
        return;
    }

    const now = Date.now();
    if (now - (lastUse.get(chatId) || 0) < 60000) {
        await sock.sendMessage(chatId, { text: '⏳ Espera un minuto antes de otro debate.' }, { quoted: message });
        return;
    }
    lastUse.set(chatId, now);

    await sock.sendMessage(chatId, { react: { text: '⚔️', key: message.key } }).catch(() => {});

    const [pro, contra] = await Promise.allSettled([
        askAI(
            `Eres un debatiente convincente. Defiende a favor del siguiente tema en español, con 3 argumentos breves y algo de humor. Tema: "${topic}"`,
            { usePersonality: false }
        ),
        askAI(
            `Eres un debatiente convincente. Defiende en contra del siguiente tema en español, con 3 argumentos breves y algo de humor. Tema: "${topic}"`,
            { usePersonality: false }
        ),
    ]);

    const proText = pro.status === 'fulfilled' ? pro.value : null;
    const contraText = contra.status === 'fulfilled' ? contra.value : null;

    if (!proText && !contraText) {
        await sock.sendMessage(chatId, { text: '❌ No pude armar el debate. Intenta de nuevo.' }, { quoted: message });
        return;
    }

    const parts = [`⚔️ *Debate IA* ⚔️`, `Tema: *${topic}*`];
    if (proText) parts.push(`🟢 *A favor*\n${proText}`);
    if (contraText) parts.push(`🔴 *En contra*\n${contraText}`);
    parts.push('> ¿Quién ganó? Respondan con 🟢 o 🔴');

    await sock.sendMessage(chatId, { text: parts.join('\n\n') }, { quoted: message });
}

module.exports = debateCommand;

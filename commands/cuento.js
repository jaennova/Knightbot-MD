const { askAI } = require('../lib/ai');

async function cuentoCommand(sock, chatId, message, rawText) {
    const topic = String(rawText || '').replace(/^\.cuento\s*/i, '').trim();

    if (!topic) {
        await sock.sendMessage(chatId, {
            text: 'Uso: `.cuento <tema>`\nEjemplo: `.cuento un boliviano que sobrevivió al operativo`',
        }, { quoted: message });
        return;
    }

    await sock.sendMessage(chatId, { react: { text: '📖', key: message.key } }).catch(() => {});

    try {
        const answer = await askAI(
            `Escribe un cuento corto en español (200 a 300 palabras) sobre: "${topic}". Debe tener inicio, nudo y un final con giro. Título llamativo.`,
            { chatId }
        );

        await sock.sendMessage(chatId, { text: `📖 *Cuento*\n\n${answer}` }, { quoted: message });
    } catch (err) {
        console.error('[cuento]', err?.message || err);
        await sock.sendMessage(chatId, { text: '❌ No pude crear el cuento. Intenta de nuevo.' }, { quoted: message });
    }
}

module.exports = cuentoCommand;

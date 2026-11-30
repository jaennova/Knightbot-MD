const settings = require("../settings");
async function aliveCommand(sock, chatId, message) {
    try {
        const message1 = `*✅ ${settings.botName} está en línea.*\n\n` +
                       `Escribe *.menu* para ver la lista de comandos.`;

        await sock.sendMessage(chatId, {
            text: message1,
            contextInfo: {
                forwardingScore: 999,
                isForwarded: true,
                forwardedNewsletterMessageInfo: {
                    newsletterJid: '',
                    newsletterName: '',
                    serverMessageId: -1
                }
            }
        }, { quoted: message });
    } catch (error) {
        console.error('Error in alive command:', error);
        await sock.sendMessage(chatId, { text: '¡El bot está activo y funcionando!' }, { quoted: message });
    }
}

module.exports = aliveCommand;
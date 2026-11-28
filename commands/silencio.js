const isAdmin = require('../lib/isAdmin');
const { parseTime, getConfig, setConfig, removeConfig } = require('../lib/silence');

async function silencioCommand(sock, chatId, message, userMessage, senderId) {
    if (!chatId.endsWith('@g.us')) {
        await sock.sendMessage(chatId, { text: 'Este comando solo funciona en grupos.' }, { quoted: message });
        return;
    }

    const { isSenderAdmin, isBotAdmin } = await isAdmin(sock, chatId, senderId);
    if (!isBotAdmin) {
        await sock.sendMessage(chatId, { text: '⚠️ Necesito ser administrador para abrir o cerrar el grupo.' }, { quoted: message });
        return;
    }
    if (!message.key.fromMe && !isSenderAdmin) {
        await sock.sendMessage(chatId, { text: '⚠️ Solo los administradores pueden configurar el horario.' }, { quoted: message });
        return;
    }

    const parts = String(userMessage || '').trim().split(/\s+/);
    const args = parts.slice(1).map((part) => part.toLowerCase());
    const config = getConfig(chatId);

    if (args.length === 0) {
        if (!config) {
            await sock.sendMessage(chatId, {
                text: '🌙 *Horario de silencio*\n\nNo está configurado.\n\nUso:\n`.silencio 23:00 07:00` — cerrar de noche\n`.silencio on` / `.silencio off`',
            }, { quoted: message });
            return;
        }

        await sock.sendMessage(chatId, {
            text: `🌙 *Horario de silencio*\n\nEstado: ${config.enabled ? 'ON' : 'OFF'}\nCierra: ${config.start}\nAbre: ${config.end}\nAhora: ${config.closed ? 'cerrado' : 'abierto'}\n\nUso:\n\`.silencio 23:00 07:00\`\n\`.silencio on\` / \`.silencio off\``,
        }, { quoted: message });
        return;
    }

    if (args[0] === 'on') {
        if (!config || !config.start || !config.end) {
            await sock.sendMessage(chatId, {
                text: '⚠️ Primero configura el horario. Ejemplo: `.silencio 23:00 07:00`',
            }, { quoted: message });
            return;
        }
        config.enabled = true;
        setConfig(chatId, config);
        await sock.sendMessage(chatId, {
            text: `✅ Horario activado: cierra a las *${config.start}* y abre a las *${config.end}*.`,
        }, { quoted: message });
        return;
    }

    if (args[0] === 'off') {
        if (config) {
            const wasClosed = !!config.closed;
            config.enabled = false;
            config.closed = false;
            setConfig(chatId, config);

            if (wasClosed) {
                try {
                    await sock.groupSettingUpdate(chatId, 'not_announcement');
                } catch (err) {
                    console.error('[silencio] no se pudo reabrir el grupo:', err?.message || err);
                }
            }
        }
        await sock.sendMessage(chatId, { text: '✅ Horario de silencio desactivado.' }, { quoted: message });
        return;
    }

    if (args.length < 2) {
        await sock.sendMessage(chatId, {
            text: 'Uso: `.silencio 23:00 07:00` (hora de cerrar y hora de abrir).',
        }, { quoted: message });
        return;
    }

    const start = parseTime(args[0]);
    const end = parseTime(args[1]);

    if (start === null || end === null) {
        await sock.sendMessage(chatId, {
            text: '❌ Formato inválido. Usa HH:MM en 24 horas.\nEjemplo: `.silencio 23:00 07:00`',
        }, { quoted: message });
        return;
    }

    const updated = {
        enabled: true,
        start: args[0],
        end: args[1],
        closed: config ? !!config.closed : false,
        lastAttempt: 0,
    };

    setConfig(chatId, updated);

    await sock.sendMessage(chatId, {
        text: `✅ Horario guardado: cierra a las *${args[0]}* y abre a las *${args[1]}*.\nSe revisa cada minuto con la hora del teléfono.`,
    }, { quoted: message });
}

module.exports = silencioCommand;

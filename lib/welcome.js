const { addWelcome, delWelcome, isWelcomeOn, addGoodbye, delGoodBye, isGoodByeOn, setWelcomeButtons, isWelcomeButtonsOn } = require('../lib/index');
const { delay } = require('@whiskeysockets/baileys');

async function handleWelcome(sock, chatId, message, match) {
    if (!match) {
        return sock.sendMessage(chatId, {
            text: `📥 *Configuración de bienvenidas*\n\n✅ *.welcome on* — Activar mensajes de bienvenida\n🛠️ *.welcome set Tu mensaje* — Establecer un mensaje personalizado\n🔘 *.welcome botones on|off* — Bienvenida con botones (Reglas / Perfil)\n🚫 *.welcome off* — Desactivar mensajes de bienvenida\n\n*Variables disponibles:*\n• {user} - Menciona al nuevo miembro\n• {group} - Muestra el nombre del grupo\n• {description} - Muestra la descripción del grupo`,
            quoted: message
        });
    }

    const [command, ...args] = match.split(' ');
    const lowerCommand = command.toLowerCase();
    const customMessage = args.join(' ');

    if (lowerCommand === 'botones' || lowerCommand === 'buttons') {
        if (!(await isWelcomeOn(chatId))) {
            return sock.sendMessage(chatId, {
                text: '⚠️ Activa primero las bienvenidas con *.welcome on*.',
                quoted: message
            });
        }

        const action = (args[0] || '').toLowerCase();
        if (action === 'on') {
            await setWelcomeButtons(chatId, true);
            return sock.sendMessage(chatId, {
                text: '✅ Bienvenida con botones *activada*. Los nuevos verán botones de Reglas y Perfil.',
                quoted: message
            });
        }
        if (action === 'off') {
            await setWelcomeButtons(chatId, false);
            return sock.sendMessage(chatId, {
                text: '✅ Bienvenida con botones *desactivada*.',
                quoted: message
            });
        }

        const enabled = await isWelcomeButtonsOn(chatId);
        return sock.sendMessage(chatId, {
            text: `🔘 Bienvenida con botones: *${enabled ? 'ON' : 'OFF'}*\n\nUso: *.welcome botones on|off*`,
            quoted: message
        });
    }

    if (lowerCommand === 'on') {
        if (await isWelcomeOn(chatId)) {
            return sock.sendMessage(chatId, { text: '⚠️ Los mensajes de bienvenida ya están *activados*.', quoted: message });
        }
        await addWelcome(chatId, true, '¡Bienvenido {user} a {group}! 🎉');
        return sock.sendMessage(chatId, { text: '✅ Mensajes de bienvenida *activados* con un mensaje simple. Usa *.welcome set [tu mensaje]* para personalizarlo.', quoted: message });
    }

    if (lowerCommand === 'off') {
        if (!(await isWelcomeOn(chatId))) {
            return sock.sendMessage(chatId, { text: '⚠️ Los mensajes de bienvenida ya están *desactivados*.', quoted: message });
        }
        await delWelcome(chatId);
        return sock.sendMessage(chatId, { text: '✅ Mensajes de bienvenida *desactivados* en este grupo.', quoted: message });
    }

    if (lowerCommand === 'set') {
        if (!customMessage) {
            return sock.sendMessage(chatId, { text: '⚠️ Proporciona un mensaje de bienvenida personalizado. Ejemplo: *.welcome set ¡Bienvenido al grupo!*', quoted: message });
        }
        await addWelcome(chatId, true, customMessage);
        return sock.sendMessage(chatId, { text: '✅ Mensaje de bienvenida personalizado *guardado correctamente*.', quoted: message });
    }

    // If no valid command is provided
    return sock.sendMessage(chatId, {
        text: `❌ Comando inválido. Usa:\n*.welcome on* - Activar\n*.welcome set [mensaje]* - Establecer mensaje\n*.welcome off* - Desactivar`,
        quoted: message
    });
}

async function handleGoodbye(sock, chatId, message, match) {
    const lower = match?.toLowerCase();

    if (!match) {
        return sock.sendMessage(chatId, {
            text: `📤 *Configuración de despedidas*\n\n✅ *.goodbye on* — Activar mensajes de despedida\n🛠️ *.goodbye set Tu mensaje* — Establecer un mensaje personalizado\n🚫 *.goodbye off* — Desactivar mensajes de despedida\n\n*Variables disponibles:*\n• {user} - Menciona al miembro que sale\n• {group} - Muestra el nombre del grupo`,
            quoted: message
        });
    }

    if (lower === 'on') {
        if (await isGoodByeOn(chatId)) {
            return sock.sendMessage(chatId, { text: '⚠️ Los mensajes de despedida ya están *activados*.', quoted: message });
        }
        await addGoodbye(chatId, true, 'Hasta luego {user} 👋');
        return sock.sendMessage(chatId, { text: '✅ Mensajes de despedida *activados* con un mensaje simple. Usa *.goodbye set [tu mensaje]* para personalizarlos.', quoted: message });
    }

    if (lower === 'off') {
        if (!(await isGoodByeOn(chatId))) {
            return sock.sendMessage(chatId, { text: '⚠️ Los mensajes de despedida ya están *desactivados*.', quoted: message });
        }
        await delGoodBye(chatId);
        return sock.sendMessage(chatId, { text: '✅ Mensajes de despedida *desactivados* en este grupo.', quoted: message });
    }

    if (lower.startsWith('set ')) {
        const customMessage = match.substring(4);
        if (!customMessage) {
            return sock.sendMessage(chatId, { text: '⚠️ Proporciona un mensaje de despedida personalizado. Ejemplo: *.goodbye set ¡Hasta luego!*', quoted: message });
        }
        await addGoodbye(chatId, true, customMessage);
        return sock.sendMessage(chatId, { text: '✅ Mensaje de despedida personalizado *guardado correctamente*.', quoted: message });
    }

    // If no valid command is provided
    return sock.sendMessage(chatId, {
        text: `❌ Comando inválido. Usa:\n*.goodbye on* - Activar\n*.goodbye set [mensaje]* - Establecer mensaje\n*.goodbye off* - Desactivar`,
        quoted: message
    });
}

module.exports = { handleWelcome, handleGoodbye };
// This code handles welcome and goodbye messages in a WhatsApp group using the Baileys library.
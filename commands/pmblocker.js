const fs = require('fs');
const isOwnerOrSudo = require('../lib/isOwner');

const PMBLOCKER_PATH = './data/pmblocker.json';

function readState() {
    try {
        if (!fs.existsSync(PMBLOCKER_PATH)) return { enabled: false, message: '⚠️ ¡Los mensajes directos están bloqueados!\nNo puedes escribirle al bot por privado. Contacta al propietario solo en los grupos.' };
        const raw = fs.readFileSync(PMBLOCKER_PATH, 'utf8');
        const data = JSON.parse(raw || '{}');
        return {
            enabled: !!data.enabled,
            message: typeof data.message === 'string' && data.message.trim() ? data.message : '⚠️ ¡Los mensajes directos están bloqueados!\nNo puedes escribirle al bot por privado. Contacta al propietario solo en los grupos.'
        };
    } catch {
        return { enabled: false, message: '⚠️ ¡Los mensajes directos están bloqueados!\nNo puedes escribirle al bot por privado. Contacta al propietario solo en los grupos.' };
    }
}

function writeState(enabled, message) {
    try {
        if (!fs.existsSync('./data')) fs.mkdirSync('./data', { recursive: true });
        const current = readState();
        const payload = {
            enabled: !!enabled,
            message: typeof message === 'string' && message.trim() ? message : current.message
        };
        fs.writeFileSync(PMBLOCKER_PATH, JSON.stringify(payload, null, 2));
    } catch {}
}

async function pmblockerCommand(sock, chatId, message, args) {
    const senderId = message.key.participant || message.key.remoteJid;
    const isOwner = await isOwnerOrSudo(senderId, sock, chatId);
    
    if (!message.key.fromMe && !isOwner) {
        await sock.sendMessage(chatId, { text: '¡Solo el propietario del bot puede usar este comando!' }, { quoted: message });
        return;
    }
    
    const argStr = (args || '').trim();
    const [sub, ...rest] = argStr.split(' ');
    const state = readState();

    if (!sub || !['on', 'off', 'status', 'setmsg'].includes(sub.toLowerCase())) {
        await sock.sendMessage(chatId, { text: '*PMBLOCKER (solo propietario)*\n\n.pmblocker on - Activar bloqueo de mensajes privados\n.pmblocker off - Desactivar el bloqueo\n.pmblocker status - Ver estado actual\n.pmblocker setmsg <texto> - Establecer mensaje de aviso' }, { quoted: message });
        return;
    }

    if (sub.toLowerCase() === 'status') {
        await sock.sendMessage(chatId, { text: `El bloqueo de privados está *${state.enabled ? 'ACTIVADO' : 'DESACTIVADO'}*\nMensaje: ${state.message}` }, { quoted: message });
        return;
    }

    if (sub.toLowerCase() === 'setmsg') {
        const newMsg = rest.join(' ').trim();
        if (!newMsg) {
            await sock.sendMessage(chatId, { text: 'Uso: .pmblocker setmsg <mensaje>' }, { quoted: message });
            return;
        }
        writeState(state.enabled, newMsg);
        await sock.sendMessage(chatId, { text: 'Mensaje del bloqueo de privados actualizado.' }, { quoted: message });
        return;
    }

    const enable = sub.toLowerCase() === 'on';
    writeState(enable);
    await sock.sendMessage(chatId, { text: `El bloqueo de privados ahora está *${enable ? 'ACTIVADO' : 'DESACTIVADO'}*.` }, { quoted: message });
}

module.exports = { pmblockerCommand, readState };



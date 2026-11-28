const { askAI } = require('../lib/ai');

const FALLBACKS = [
    'No gastes energía en discutir con quien no quiere entender.',
    'Si algo te da paz, probablemente va por buen camino.',
    'Hazlo ahora si te toma menos de dos minutos.',
    'La persona que te cae mal también tiene días difíciles.',
    'Antes de responder enojado, respira y espera diez minutos.',
    'Aprende algo nuevo hoy, aunque sea algo pequeño.',
    'El mejor chiste es el que no necesita explicación.',
    'No prometas cuando estés emocionado ni decidas cuando estés enojado.',
    'Cuida a quien te busca cuando no necesitas nada.',
    'A veces el mejor plan es dormir temprano.',
];

async function consejoCommand(sock, chatId, message) {
    await sock.sendMessage(chatId, { react: { text: '💡', key: message.key } }).catch(() => {});

    let advice;
    try {
        advice = await askAI(
            'Da un consejo breve, original y útil en español (máximo 3 líneas). Debe sonar humano, con un toque de humor y sin frases de autoayuda genéricas.',
            { chatId }
        );
    } catch (err) {
        console.error('[consejo]', err?.message || err);
        advice = FALLBACKS[Math.floor(Math.random() * FALLBACKS.length)];
    }

    await sock.sendMessage(chatId, { text: `💡 *Consejo*\n\n${advice}` }, { quoted: message });
}

module.exports = consejoCommand;

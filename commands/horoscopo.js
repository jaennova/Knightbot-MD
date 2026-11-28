const { askAI } = require('../lib/ai');

const SIGNS = {
    aries: { name: 'Aries', emoji: '♈' },
    tauro: { name: 'Tauro', emoji: '♉' },
    geminis: { name: 'Géminis', emoji: '♊', aliases: ['gemini'] },
    cancer: { name: 'Cáncer', emoji: '♋' },
    leo: { name: 'Leo', emoji: '♌' },
    virgo: { name: 'Virgo', emoji: '♍' },
    libra: { name: 'Libra', emoji: '♎' },
    escorpio: { name: 'Escorpio', emoji: '♏', aliases: ['escorpion'] },
    sagitario: { name: 'Sagitario', emoji: '♐' },
    capricornio: { name: 'Capricornio', emoji: '♑' },
    acuario: { name: 'Acuario', emoji: '♒' },
    piscis: { name: 'Piscis', emoji: '♓' },
};

const FALLBACKS = [
    'Hoy es buen día para mandar ese mensaje que llevas posponiendo.',
    'Cuidado con los enojos: alguien del grupo puede estar buscando pelea.',
    'Tu suerte está en los detalles pequeños, no en las grandes apuestas.',
    'Alguien te debe una disculpa y no sabe cómo empezar.',
    'Hoy brillas en el chat, pero no te confíes del operativo.',
    'Es momento de ordenar pendientes antes de que se acumulen.',
    'Una buena noticia llega por donde menos la esperas.',
    'No tomes decisiones importantes con hambre ni con sueño.',
    'Tu carisma está al máximo: úsalo para bien y no para deber favores.',
    'Hoy conviene escuchar más de lo que hablas.',
];

const lastUse = new Map();

function normalize(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function resolveSign(input) {
    const key = normalize(input);
    if (!key) return null;
    if (SIGNS[key]) return { key, ...SIGNS[key] };
    for (const [signKey, sign] of Object.entries(SIGNS)) {
        if ((sign.aliases || []).includes(key)) return { key: signKey, ...sign };
    }
    return null;
}

async function horoscopoCommand(sock, chatId, message, rawText) {
    const input = String(rawText || '').replace(/^\.hor[oó]scopo\s*/i, '').trim();
    const sign = resolveSign(input);

    if (!sign) {
        await sock.sendMessage(chatId, {
            text: 'Uso: `.horoscopo <signo>`\nSignos: aries, tauro, geminis, cancer, leo, virgo, libra, escorpio, sagitario, capricornio, acuario, piscis.',
        }, { quoted: message });
        return;
    }

    const now = Date.now();
    if (now - (lastUse.get(chatId) || 0) < 10000) {
        await sock.sendMessage(chatId, { text: '⏳ Espera unos segundos antes de otro horóscopo.' }, { quoted: message });
        return;
    }
    lastUse.set(chatId, now);

    await sock.sendMessage(chatId, { react: { text: sign.emoji, key: message.key } }).catch(() => {});

    let prediction;
    try {
        prediction = await askAI(
            `Escribe un horóscopo breve y divertido para ${sign.name} para hoy. Incluye amor, trabajo/estudio y un consejo. Máximo 5 líneas. En español.`,
            { chatId }
        );
    } catch (err) {
        console.error('[horoscopo]', err?.message || err);
        const shuffled = [...FALLBACKS].sort(() => Math.random() - 0.5);
        prediction = `Amor: ${shuffled[0]}\nTrabajo/estudio: ${shuffled[1]}\nConsejo: ${shuffled[2]}`;
    }

    await sock.sendMessage(chatId, {
        text: `${sign.emoji} *Horóscopo de ${sign.name}*\n\n${prediction}`,
    }, { quoted: message });
}

module.exports = horoscopoCommand;

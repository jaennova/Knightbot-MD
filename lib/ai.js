const fs = require('fs');
const path = require('path');
const APIs = require('./api');

const PERSONALITY_PATH = path.join(__dirname, '..', 'data', 'personality.json');

const PERSONALITIES = {
    normal: {
        label: 'Normal',
        prompt: '',
    },
    sarcastico: {
        label: 'Sarcástico',
        prompt: 'Responde con sarcasmo ligero, humor seco y un toque de burla, sin insultos graves.',
    },
    amable: {
        label: 'Amable',
        prompt: 'Responde de forma cálida, amable, paciente y con emojis suaves.',
    },
    grosero: {
        label: 'Grosero',
        prompt: 'Responde con humor negro, palabras fuertes y actitud grosera, pero sin odio real ni ataques personales.',
    },
    poeta: {
        label: 'Poeta',
        prompt: 'Responde siempre en verso, con rima y tono poético.',
    },
    gamer: {
        label: 'Gamer',
        prompt: 'Responde con jerga gamer, emojis y referencias a videojuegos.',
    },
    mexicano: {
        label: 'Mexicano',
        prompt: 'Responde con expresiones mexicanas, albures suaves y mucho sabor local.',
    },
};

function loadPersonalities() {
    try {
        if (!fs.existsSync(PERSONALITY_PATH)) return {};
        const data = JSON.parse(fs.readFileSync(PERSONALITY_PATH, 'utf8'));
        return data && typeof data === 'object' ? data : {};
    } catch (err) {
        console.error('[ai] no se pudo leer personality.json:', err.message);
        return {};
    }
}

function savePersonalities(data) {
    try {
        fs.mkdirSync(path.dirname(PERSONALITY_PATH), { recursive: true });
        fs.writeFileSync(PERSONALITY_PATH, JSON.stringify(data, null, 2));
        return true;
    } catch (err) {
        console.error('[ai] no se pudo guardar personality.json:', err.message);
        return false;
    }
}

function getPersonality(chatId) {
    if (!chatId) return 'normal';
    const data = loadPersonalities();
    const key = String(data[chatId] || 'normal').toLowerCase();
    return PERSONALITIES[key] ? key : 'normal';
}

function setPersonality(chatId, key) {
    const normalized = String(key || '').toLowerCase();
    if (!PERSONALITIES[normalized]) return false;

    const data = loadPersonalities();
    if (normalized === 'normal') {
        delete data[chatId];
    } else {
        data[chatId] = normalized;
    }
    savePersonalities(data);
    return true;
}

function personalityPrompt(chatId) {
    const key = getPersonality(chatId);
    return PERSONALITIES[key]?.prompt || '';
}

/**
 * Pregunta a la IA con fallback en cadena.
 * @param {string} prompt
 * @param {{ chatId?: string, usePersonality?: boolean }} options
 */
async function askAI(prompt, options = {}) {
    const { chatId, usePersonality = true } = options;
    const cleanPrompt = String(prompt || '').trim().slice(0, 6000);
    if (!cleanPrompt) throw new Error('Prompt vacío');

    const prefix = usePersonality && chatId ? personalityPrompt(chatId) : '';
    const fullPrompt = prefix ? `${prefix}\n\n${cleanPrompt}` : cleanPrompt;

    const steps = [
        ['Knight chat', () => APIs.knightChatAI(fullPrompt)],
        ['Knight gpt', () => APIs.knightGptAI(fullPrompt)],
        ['fallback', () => APIs.fallbackChatAI(fullPrompt)],
    ];

    let lastError;
    for (const [name, run] of steps) {
        try {
            const answer = await run();
            if (answer && String(answer).trim()) {
                console.log(`[ai] OK via ${name}`);
                return String(answer).trim();
            }
        } catch (err) {
            lastError = err;
            console.log(`[ai] ${name} failed:`, err?.message || err);
        }
    }

    throw lastError || new Error('No se pudo obtener respuesta de la IA');
}

function extractText(message) {
    return (
        message?.message?.conversation ||
        message?.message?.extendedTextMessage?.text ||
        message?.message?.imageMessage?.caption ||
        message?.message?.videoMessage?.caption ||
        ''
    );
}

function extractQuotedText(message) {
    const context = message?.message?.extendedTextMessage?.contextInfo;
    const quoted = context?.quotedMessage;
    if (!quoted) return '';
    return (
        quoted.conversation ||
        quoted.extendedTextMessage?.text ||
        quoted.imageMessage?.caption ||
        quoted.videoMessage?.caption ||
        ''
    );
}

module.exports = {
    PERSONALITIES,
    getPersonality,
    setPersonality,
    personalityPrompt,
    askAI,
    extractText,
    extractQuotedText,
};

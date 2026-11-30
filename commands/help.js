const settings = require('../settings');

async function helpCommand(sock, chatId, message) {
    const helpMessage = `
╔═══════════════════╗
   *🤖 ${settings.botName || 'Bot'}*
   Versión: *${settings.version || '3.0.0'}*
╚═══════════════════╝

*Comandos disponibles:*

╔═══════════════════╗
🌐 *Comandos generales*:
║ ➤ .help o .menu
║ ➤ .ping
║ ➤ .alive
║ ➤ .tts <texto>
║ ➤ .joke
║ ➤ .quote
║ ➤ .fact
║ ➤ .weather <ciudad>
║ ➤ .news
║ ➤ .attp <texto>
║ ➤ .lyrics <canción>
║ ➤ .8ball <pregunta>
║ ➤ .groupinfo
║ ➤ .staff o .admins
║ ➤ .vv
║ ➤ .vv2
║ ➤ .trt <texto> <idioma>
║ ➤ .ss <enlace>
║ ➤ .jid
║ ➤ .url
╚═══════════════════╝

╔═══════════════════╗
👮‍♂️ *Comandos de administración*:
║ ➤ .ban @usuario
║ ➤ .promote @usuario
║ ➤ .demote @usuario
║ ➤ .mute <minutos>
║ ➤ .unmute
║ ➤ .delete o .del
║ ➤ .kick @usuario
║ ➤ .warnings @usuario
║ ➤ .warn @usuario
║ ➤ .antilink
║ ➤ .antibadword
║ ➤ .clear
║ ➤ .tag <mensaje>
║ ➤ .tagall
║ ➤ .tagnotadmin
║ ➤ .hidetag <mensaje>
║ ➤ .chatbot
║ ➤ .resetlink
║ ➤ .antitag <on/off>
║ ➤ .welcome <on/off>
║ ➤ .goodbye <on/off>
║ ➤ .antibot <on/off/set/get>
║ ➤ .setgdesc <descripción>
║ ➤ .setgname <nombre>
║ ➤ .setgpp (responde a una imagen)
║ ➤ .groupstatus [texto]
╚═══════════════════╝

╔═══════════════════╗
⚙️ *Gestión del bot*:
║ ➤ .mode <public/admin/private>
║ ➤ .clearsession
║ ➤ .antidelete
║ ➤ .cleartmp
║ ➤ .update
║ ➤ .settings
║ ➤ .setpp (responde a una imagen)
║ ➤ .autoreact <on/off>
║ ➤ .autostatus <on/off>
║ ➤ .autostatus react <on/off>
║ ➤ .savestatus [on/off]
║ ➤ .autotyping <on/off>
║ ➤ .autoread <on/off>
║ ➤ .anticall <on/off>
║ ➤ .pmblocker <on/off/status>
║ ➤ .pmblocker setmsg <texto>
║ ➤ .setmention (responde a un mensaje)
║ ➤ .mention <on/off>
╚═══════════════════╝

╔═══════════════════╗
🎨 *Imágenes y stickers*:
║ ➤ .blur <imagen>
║ ➤ .simage (responde a un sticker)
║ ➤ .sticker (responde a una imagen/video)
║ ➤ .saudio (sticker con sonido)
║ ➤ .removebg
║ ➤ .remini
║ ➤ .crop (responde a sticker/imagen/video)
║ ➤ .tgsticker <enlace>
║ ➤ .meme
║ ➤ .take <nombre del paquete>
║ ➤ .emojimix <emoji1>+<emoji2>
║ ➤ .igs <enlace de Instagram>
║ ➤ .igsc <enlace de Instagram>
╚═══════════════════╝

╔═══════════════════╗
🖼️ *Comandos de pies*:
║ ➤ .pies <país>
║ ➤ .china
║ ➤ .indonesia
║ ➤ .japan
║ ➤ .korea
║ ➤ .hijab
╚═══════════════════╝

╔═══════════════════╗
🎮 *Juegos*:
║ ➤ .tictactoe @usuario
║ ➤ .hangman
║ ➤ .guess <letra>
║ ➤ .trivia
║ ➤ .answer <respuesta>
║ ➤ .truth
║ ➤ .dare
╚═══════════════════╝

╔═══════════════════╗
🤖 *Inteligencia artificial*:
║ ➤ .ai <pregunta>
║ ➤ .gpt <pregunta>
║ ➤ .gemini <pregunta>
║ ➤ .imagine <descripción>
║ ➤ .flux <descripción>
║ ➤ .sora <descripción>
╚═══════════════════╝

╔═══════════════════╗
🎯 *Diversión*:
║ ➤ .compliment @usuario
║ ➤ .insult @usuario
║ ➤ .flirt
║ ➤ .shayari
║ ➤ .goodnight
║ ➤ .roseday
║ ➤ .character @usuario
║ ➤ .wasted @usuario
║ ➤ .ship @usuario
║ ➤ .simp @usuario
║ ➤ .stupid @usuario [texto]
╚═══════════════════╝

╔═══════════════════╗
🎯 *Operativo*:
║ ➤ .bolivianos [n]
║ ➤ .bolivianos top
║ ➤ .ruleta
║ ➤ .escudo
║ ➤ .perfil [@usuario]
╚═══════════════════╝

╔═══════════════════╗
🔤 *Texto decorado*:
║ ➤ .metallic <texto>
║ ➤ .ice <texto>
║ ➤ .snow <texto>
║ ➤ .impressive <texto>
║ ➤ .matrix <texto>
║ ➤ .light <texto>
║ ➤ .neon <texto>
║ ➤ .devil <texto>
║ ➤ .purple <texto>
║ ➤ .thunder <texto>
║ ➤ .leaves <texto>
║ ➤ .1917 <texto>
║ ➤ .arena <texto>
║ ➤ .hacker <texto>
║ ➤ .sand <texto>
║ ➤ .blackpink <texto>
║ ➤ .glitch <texto>
║ ➤ .fire <texto>
╚═══════════════════╝

╔═══════════════════╗
📥 *Descargas*:
║ ➤ .play <canción>
║ ➤ .song <canción>
║ ➤ .spotify <búsqueda>
║ ➤ .instagram <enlace>
║ ➤ .facebook <enlace>
║ ➤ .twitter <enlace>
║ ➤ .tiktok <enlace>
║ ➤ .video <canción>
║ ➤ .ytmp4 <enlace>
╚═══════════════════╝

╔═══════════════════╗
🧩 *Varios*:
║ ➤ .heart
║ ➤ .horny
║ ➤ .circle
║ ➤ .lgbt
║ ➤ .lolice
║ ➤ .its-so-stupid
║ ➤ .namecard
║ ➤ .oogway
║ ➤ .tweet
║ ➤ .ytcomment
║ ➤ .comrade
║ ➤ .gay
║ ➤ .glass
║ ➤ .jail
║ ➤ .passed
║ ➤ .triggered
╚═══════════════════╝

╔═══════════════════╗
🖼️ *Anime*:
║ ➤ .nom
║ ➤ .poke
║ ➤ .cry
║ ➤ .kiss
║ ➤ .pat
║ ➤ .hug
║ ➤ .wink
║ ➤ .facepalm
╚═══════════════════╝
`;

    try {
        await sock.sendMessage(chatId, { text: helpMessage }, { quoted: message });
    } catch (error) {
        console.error('Error en el comando help:', error);
    }
}

module.exports = helpCommand;

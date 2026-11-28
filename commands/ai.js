const { askAI } = require('../lib/ai');

async function aiCommand(sock, chatId, message) {
  try {
    const text =
      message.message?.conversation || message.message?.extendedTextMessage?.text || '';
    const query = text.replace(/^\.(?:ai|gpt|gemini)\s*/i, '').trim();

    if (!query) {
      return sock.sendMessage(
        chatId,
        { text: 'Usage: `.ai <question>`\nExample: `.ai write a basic html page`' },
        { quoted: message }
      );
    }

    await sock.sendMessage(chatId, { react: { text: '🤖', key: message.key } }).catch(() => {});

    const answer = await askAI(query, { chatId });

    await sock.sendMessage(chatId, { text: answer }, { quoted: message });
  } catch (err) {
    console.error('[ai]', err?.message || err);
    await sock.sendMessage(
      chatId,
      { text: '❌ Failed to get AI response. Try again later.' },
      { quoted: message }
    );
  }
}

module.exports = aiCommand;

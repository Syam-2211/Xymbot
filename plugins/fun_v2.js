const { cmd } = require('../command');
const axios = require('axios');

cmd({
    pattern: 'fact',
    alias: ['funfact'],
    react: '🧠',
    desc: 'Get a random interesting fact',
    category: 'game',
    filename: __filename
},
async (conn, mek, m, { reply }) => {
    try {
        const { data } = await axios.get('https://uselessfacts.jsph.pl/api/v2/facts/random', { timeout: 10000 });
        reply(`🧠 *RANDOM FACT*\n\n${data.text}\n\n> Powered by ${global.botName || 'XYMBOT'}`);
    } catch (_) {
        reply('🧠 Honey never spoils — archaeologists have found 3,000-year-old honey in Egyptian tombs that is still edible!');
    }
});

cmd({
    pattern: 'pickup',
    alias: ['rizz', 'flirt'],
    react: '💘',
    desc: 'Get a random pickup line',
    category: 'game',
    filename: __filename
},
async (conn, mek, m, { reply }) => {
    const lines = [
        "Are you a Wi-Fi signal? Because I'm feeling a strong connection.",
        "Do you have a map? I keep getting lost in your eyes.",
        "Are you made of copper and tellurium? Because you're Cu-Te.",
        "If being cute was a crime, you'd be serving a life sentence.",
        "I'm no photographer, but I can picture us together."
    ];
    reply(`💘 *PICKUP LINE*\n\n_${lines[Math.floor(Math.random() * lines.length)]}_`);
});

cmd({
    pattern: 'roast',
    react: '🔥',
    desc: 'Send a playful roast to a mentioned user',
    category: 'game',
    filename: __filename
},
async (conn, mek, m, { from, reply }) => {
    const mentioned = mek.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
    const roasts = [
        "You're the reason the gene pool needs a lifeguard.",
        "I'd agree with you, but then we'd both be wrong.",
        "You bring everyone so much joy… when you leave the room.",
        "Your secrets are always safe with me. I never even listen when you tell me them.",
        "You're not stupid; you just have bad luck thinking."
    ];
    const line = roasts[Math.floor(Math.random() * roasts.length)];
    if (mentioned) {
        await conn.sendMessage(from, { text: `🔥 @${mentioned.split('@')[0]}, ${line}`, mentions: [mentioned] }, { quoted: mek });
    } else {
        reply(`🔥 ${line}`);
    }
});

cmd({
    pattern: 'ship',
    alias: ['love', 'match'],
    react: '❤️',
    desc: 'Check love compatibility between two users',
    category: 'game',
    filename: __filename
},
async (conn, mek, m, { from, sender, reply }) => {
    const mentioned = mek.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const u1 = mentioned[0] || sender;
    const u2 = mentioned[1] || mek.message?.extendedTextMessage?.contextInfo?.participant;
    if (!u2) return reply('❤️ Mention two users or reply to someone with `.ship @user`');

    const pct = Math.floor(Math.random() * 101);
    const bar = '█'.repeat(Math.floor(pct / 10)) + '░'.repeat(10 - Math.floor(pct / 10));
    await conn.sendMessage(from, {
        text: `💘 *LOVE METER*\n\n@${u1.split('@')[0]} ❤️ @${u2.split('@')[0]}\n\n[${bar}] *${pct}%*`,
        mentions: [u1, u2]
    }, { quoted: mek });
});

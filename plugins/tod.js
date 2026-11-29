const { cmd } = require('../command');
const axios = require('axios');

const TRUTHS = [
    'What is the most embarrassing message you ever sent to the wrong group?',
    'Who in this group do you trust the most with a secret?',
    'What is the longest you have gone without checking your phone?',
    'What is one app on your phone you would never let your friends open?',
    'Have you ever pretended your internet was lagging to leave a call or chat?',
    'What is the biggest lie you told this month?',
    'Who was your first celebrity crush?',
    'What is the weirdest thing in your search history right now?'
];

const DARES = [
    'Send a 10-second voice note singing the chorus of your favorite song!',
    'Put your phone battery percentage and your last emoji in the chat right now.',
    'Change your WhatsApp About/Bio to "I lost a bet to Xymbot 🤖" for 1 hour.',
    'Send the 5th photo in your camera roll (no cheating!).',
    'Type a full sentence using only emojis and let the group guess what it means.',
    'Tag the 3rd person in the group member list and give them an honest compliment.',
    'Send a voice note speaking in a robot voice for 5 seconds.'
];

async function getPrompt(type) {
    try {
        const res = await axios.get(`https://api.truthordarebot.xyz/v1/${type}`, { timeout: 4500 });
        if (res.data?.question) return res.data.question;
    } catch (_) { }
    const pool = type === 'truth' ? TRUTHS : DARES;
    return pool[Math.floor(Math.random() * pool.length)];
}

cmd({
    pattern: 'truth',
    react: '🤥',
    desc: 'Get a Truth question for group games',
    category: 'game',
    filename: __filename
},
    async (conn, mek, m, { from, pushname }) => {
        const q = await getPrompt('truth');
        await conn.sendMessage(from, {
            text: `🤥 *TRUTH FOR ${pushname.toUpperCase()}*\n\n"${q}"`
        }, { quoted: mek });
    });

cmd({
    pattern: 'dare',
    react: '🔥',
    desc: 'Get a Dare challenge for group games',
    category: 'game',
    filename: __filename
},
    async (conn, mek, m, { from, pushname }) => {
        const q = await getPrompt('dare');
        await conn.sendMessage(from, {
            text: `🔥 *DARE FOR ${pushname.toUpperCase()}*\n\n"${q}"`
        }, { quoted: mek });
    });

cmd({
    pattern: 'tod',
    alias: ['truthordare'],
    react: '🎲',
    desc: 'Random Truth or Dare challenge',
    category: 'game',
    filename: __filename
},
    async (conn, mek, m, { from, pushname }) => {
        const pick = Math.random() < 0.5 ? 'truth' : 'dare';
        const q = await getPrompt(pick);
        const badge = pick === 'truth' ? '🤥 *TRUTH*' : '🔥 *DARE*';
        await conn.sendMessage(from, {
            text: `🎲 *TRUTH OR DARE — ${pushname.toUpperCase()}*\n\n${badge}: "${q}"`
        }, { quoted: mek });
    });
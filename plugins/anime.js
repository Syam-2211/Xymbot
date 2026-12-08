const { cmd } = require('../command');
const axios = require('axios');

cmd({
    pattern: 'anime',
    alias: ['animesearch', 'mal'],
    react: '🎌',
    desc: 'Search anime details from MyAnimeList',
    category: 'search',
    filename: __filename
},
async (conn, mek, m, { from, q, reply }) => {
    if (!q) return reply('🎌 *Usage:* `.anime <title>`\n*Example:* `.anime Attack on Titan`');
    try {
        const { data } = await axios.get(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(q)}&limit=1`, { timeout: 15000 });
        const a = data?.data?.[0];
        if (!a) return reply(`❌ No anime found for *${q}*.`);

        const caption =
            `🎌 *${a.title}* (${a.year || 'N/A'})\n\n` +
            `⭐ *Score:* ${a.score || 'N/A'} | 📺 *Episodes:* ${a.episodes || '?'}\n` +
            `📌 *Status:* ${a.status || 'N/A'}\n` +
            `🎭 *Genres:* ${(a.genres || []).map(g => g.name).join(', ') || 'N/A'}\n\n` +
            `📖 *Synopsis:* ${(a.synopsis || '').slice(0, 300)}...\n\n` +
            `> Powered by ${global.botName || 'XYMBOT'}`;

        const img = a.images?.jpg?.large_image_url || a.images?.jpg?.image_url;
        if (img) {
            await conn.sendMessage(from, { image: { url: img }, caption }, { quoted: mek });
        } else {
            await reply(caption);
        }
    } catch (e) {
        reply('❌ Anime search failed: ' + e.message);
    }
});

cmd({
    pattern: 'waifu',
    react: '🌸',
    desc: 'Get a random anime waifu image',
    category: 'game',
    filename: __filename
},
async (conn, mek, m, { from, reply }) => {
    try {
        const { data } = await axios.get('https://api.waifu.pics/sfw/waifu', { timeout: 12000 });
        if (!data?.url) return reply('❌ Could not fetch image.');
        await conn.sendMessage(from, { image: { url: data.url }, caption: `🌸 *Waifu* • ${global.botName || 'XYMBOT'}` }, { quoted: mek });
    } catch (e) {
        reply('❌ Error: ' + e.message);
    }
});

cmd({
    pattern: 'neko',
    react: '🐱',
    desc: 'Get a random anime neko image',
    category: 'game',
    filename: __filename
},
async (conn, mek, m, { from, reply }) => {
    try {
        const { data } = await axios.get('https://api.waifu.pics/sfw/neko', { timeout: 12000 });
        if (!data?.url) return reply('❌ Could not fetch image.');
        await conn.sendMessage(from, { image: { url: data.url }, caption: `🐱 *Neko* • ${global.botName || 'XYMBOT'}` }, { quoted: mek });
    } catch (e) {
        reply('❌ Error: ' + e.message);
    }
});

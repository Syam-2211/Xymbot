const { cmd } = require('../command');
const axios = require('axios');

cmd({
    pattern: 'news',
    alias: ['headlines', 'worldnews'],
    react: '📰',
    desc: 'Get latest world news headlines',
    category: 'search',
    filename: __filename
},
async (conn, mek, m, { from, q, reply }) => {
    try {
        await reply('📰 *Fetching latest headlines...*');
        const topic = q ? encodeURIComponent(q.trim()) : 'world';
        const { data } = await axios.get(`https://api.rss2json.com/v1/api.json?rss_url=https://news.google.com/rss/search?q=${topic}&hl=en-IN&gl=IN&ceid=IN:en`, { timeout: 15000 });
        const items = (data?.items || []).slice(0, 6);
        if (!items.length) return reply('❌ No news found for that topic.');

        let text = `📰 *LATEST NEWS (${q ? q.toUpperCase() : 'WORLD'})*\n\n`;
        items.forEach((item, i) => {
            text += `*${i + 1}. ${item.title}*\n🔗 ${item.link}\n\n`;
        });
        text += `> Powered by ${global.botName || 'XYMBOT'}`;
        await conn.sendMessage(from, { text }, { quoted: mek });
    } catch (e) {
        reply('❌ Failed to fetch news: ' + e.message);
    }
});

cmd({
    pattern: 'technews',
    alias: ['tech'],
    react: '💻',
    desc: 'Get latest technology news',
    category: 'search',
    filename: __filename
},
async (conn, mek, m, { from, reply }) => {
    try {
        await reply('💻 *Fetching tech news...*');
        const { data } = await axios.get('https://api.rss2json.com/v1/api.json?rss_url=https://techcrunch.com/feed/', { timeout: 15000 });
        const items = (data?.items || []).slice(0, 5);
        if (!items.length) return reply('❌ Could not fetch tech news.');

        let text = `💻 *LATEST TECH NEWS*\n\n`;
        items.forEach((item, i) => {
            text += `*${i + 1}. ${item.title}*\n🔗 ${item.link}\n\n`;
        });
        text += `> Powered by ${global.botName || 'XYMBOT'}`;
        await conn.sendMessage(from, { text }, { quoted: mek });
    } catch (e) {
        reply('❌ Tech news error: ' + e.message);
    }
});

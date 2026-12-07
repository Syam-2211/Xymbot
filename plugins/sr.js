const { cmd } = require('../command');
const axios = require('axios');
const { Sticker, StickerTypes } = require('wa-sticker-formatter');

async function fetchStickerUrls(query) {
    const urls = [];

    // 1. Siputzx Sticker Search API
    try {
        const { data } = await axios.get(`https://api.siputzx.my.id/api/s/sticker?query=${encodeURIComponent(query)}`, { timeout: 12000 });
        const list = data?.data || data?.result || [];
        if (Array.isArray(list)) {
            for (const item of list) {
                const u = typeof item === 'string' ? item : (item?.url || item?.sticker || item?.image);
                if (u && u.startsWith('http')) urls.push(u);
            }
        }
    } catch (_) {}

    // 2. Tenor public search fallback (supports English, Malayalam, Manglish, Unicode)
    if (urls.length < 3) {
        try {
            const tenorKey = process.env.TENOR_API_KEY || 'LIVDSRZULELA';
            const { data } = await axios.get(
                `https://g.tenor.com/v1/search?q=${encodeURIComponent(query)}&key=${tenorKey}&limit=5&media_filter=minimal`,
                { timeout: 12000 }
            );
            for (const res of (data?.results || [])) {
                const u = res?.media?.[0]?.tinygif?.url || res?.media?.[0]?.gif?.url;
                if (u) urls.push(u);
            }
        } catch (_) {}
    }

    return [...new Set(urls)].slice(0, 3);
}

cmd({
    pattern: 'sr',
    alias: ['stickersearch', 'searchsticker', 'ssearch'],
    react: '🎭',
    desc: 'Search & send stickers in any language (English, Malayalam, Manglish)',
    category: 'tools',
    filename: __filename
},
async (conn, mek, m, { from, q, reply }) => {
    if (!q) {
        return reply(
            `🎭 *STICKER SEARCH (.sr)*\n\n` +
            `*Usage:* \`.sr <keyword>\`\n` +
            `*Examples:*\n` +
            `• \`.sr funny cat\`\n` +
            `• \`.sr malayalam comedy\`\n` +
            `• \`.sr mohanlal mass\`\n` +
            `• \`.sr ചിരി\``
        );
    }

    await reply(`🔍 *Searching stickers for:* _${q}_ ...`);

    try {
        const urls = await fetchStickerUrls(q.trim());
        if (!urls.length) {
            return reply(`❌ No stickers found for *${q}*. Try another keyword!`);
        }

        const packname = global.packname || 'XYMBOT';
        const author = global.ownerName || 'SYAM SER';
        let sent = 0;

        for (const url of urls) {
            try {
                const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 15000 });
                const buf = Buffer.from(res.data);
                const sticker = new Sticker(buf, {
                    pack: packname,
                    author,
                    type: StickerTypes.FULL,
                    quality: 60
                });
                const webp = await sticker.toBuffer();
                await conn.sendMessage(from, { sticker: webp }, { quoted: mek });
                sent++;
            } catch (_) {}
        }

        if (sent === 0) {
            reply('❌ Found results, but could not convert them to WhatsApp stickers.');
        }
    } catch (e) {
        console.error('[SR Error]:', e);
        reply('❌ Sticker search failed: ' + e.message);
    }
});

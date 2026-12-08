const { cmd } = require('../command');
const axios = require('axios');

cmd({
    pattern: "google",
    alias: ["search", "find", "gsearch"],
    react: "🔍",
    desc: "Search Google/Web in real-time",
    category: "search",
    filename: __filename
},
async (conn, mek, m, { from, q, reply }) => {
    try {
        if (!q) return reply("⚠️ What do you want to search?\nExample: *.google today gold rate in kerala*");

        await reply("🔍 *Searching...*");
        const botName = global.botName || "XYMBOT";

        // Use DuckDuckGo Instant Answer + HTML Lite fallback
        const { data } = await axios.get(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q.trim())}`, {
            timeout: 15000,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
            }
        });

        const results = [];
        const regex = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
        let match;
        while ((match = regex.exec(data)) !== null && results.length < 5) {
            const url = decodeURIComponent(match[1].replace(/^\/\/duckduckgo\.com\/l\/\?uddg=/, '').split('&')[0]);
            const title = match[2].replace(/<[^>]+>/g, '').trim();
            const snippet = match[3].replace(/<[^>]+>/g, '').trim();
            if (title && url.startsWith('http')) {
                results.push({ title, url, snippet });
            }
        }

        if (!results.length) {
            try {
                const { data: ddg } = await axios.get(`https://api.duckduckgo.com/?q=${encodeURIComponent(q.trim())}&format=json&no_html=1`, { timeout: 10000 });
                if (ddg?.AbstractText) {
                    results.push({ title: ddg.Heading || q, url: ddg.AbstractURL || 'https://duckduckgo.com', snippet: ddg.AbstractText });
                }
                for (const t of (ddg?.RelatedTopics || []).slice(0, 4)) {
                    if (t?.Text && t?.FirstURL) results.push({ title: t.Text.slice(0, 60), url: t.FirstURL, snippet: t.Text });
                }
            } catch (_) {}
        }

        if (!results.length) {
            return reply(`❌ No search results found for: *${q}*`);
        }

        let text = `🔍 *WEB SEARCH RESULTS*\n📌 *Query:* ${q}\n\n`;
        results.forEach((r, i) => {
            text += `*${i + 1}. ${r.title}*\n`;
            if (r.snippet) text += `${r.snippet}\n`;
            text += `🔗 ${r.url}\n\n`;
        });
        text += `> Powered by ${botName}`;

        await conn.sendMessage(from, { text }, { quoted: mek });
    } catch (e) {
        console.error('[Google Search Error]:', e.message);
        reply("❌ Failed to fetch search results. Please try again.");
    }
});

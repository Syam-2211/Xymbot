const { cmd } = require('../command');
const axios = require('axios');

cmd({
    pattern: "ai",
    alias: ["gpt", "gemini", "bot", "chat"],
    react: "🧠",
    desc: "Chat with AI using Gemini, OpenAI, or free Pollinations fallback",
    category: "ai",
    filename: __filename
},
async (conn, mek, m, { q, reply }) => {
    try {
        if (!q) return reply("Hey! 👋 Ask me anything!\n\nExample: *.ai What is the capital of France?*");

        await reply("🤔 *Thinking...*");

        const geminiKey = process.env.GEMINI_API_KEY || global.GEMINI_API_KEY;
        const openAiKey = process.env.OPENAI_API_KEY || global.OPENAI_API_KEY;

        // 1. Primary: Google Gemini
        if (geminiKey && !geminiKey.includes('your_gemini')) {
            const models = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-pro-latest'];
            for (const model of models) {
                try {
                    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
                    const res = await axios.post(endpoint, {
                        contents: [{ role: 'user', parts: [{ text: q }] }]
                    }, { headers: { 'Content-Type': 'application/json' }, timeout: 25000 });
                    const replyText = res.data?.candidates?.[0]?.content?.parts?.[0]?.text;
                    if (replyText) {
                        return reply(`🤖 *${global.botName || 'XYMBOT'} AI*\n\n${replyText.trim()}`);
                    }
                } catch (_) {}
            }
        }

        // 2. Secondary: OpenAI
        if (openAiKey && !openAiKey.includes('your_openai')) {
            try {
                const res = await axios.post('https://api.openai.com/v1/chat/completions', {
                    model: 'gpt-4o-mini',
                    messages: [{ role: 'user', content: q }]
                }, {
                    headers: { 'Authorization': `Bearer ${openAiKey}`, 'Content-Type': 'application/json' },
                    timeout: 25000
                });
                const replyText = res.data?.choices?.[0]?.message?.content;
                if (replyText) {
                    return reply(`🤖 *${global.botName || 'XYMBOT'} AI*\n\n${replyText.trim()}`);
                }
            } catch (_) {}
        }

        // 3. Free No-Key Fallback: Pollinations AI
        try {
            const res = await axios.get(`https://text.pollinations.ai/${encodeURIComponent(q)}`, { timeout: 25000 });
            if (res.data && typeof res.data === 'string' && !res.data.toLowerCase().includes('error')) {
                return reply(`🤖 *${global.botName || 'XYMBOT'} AI*\n\n${res.data.trim()}`);
            }
        } catch (_) {}

        return reply("⚠️ Sorry, unable to process your AI request right now. Please try again shortly!");
    } catch (e) {
        console.error('AI Error:', e.message);
        reply("⚠️ An unexpected error occurred while communicating with AI.");
    }
});

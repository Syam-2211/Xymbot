const { cmd } = require('../command');
const axios = require('axios');
const os = require('os');
const mongoose = require('mongoose');

// ═══════════════════════════════════════════════════════════════════════════
//  IN-MEMORY AXIOS TELEMETRY TRACKER (Tracks all outgoing API calls & 429s)
// ═══════════════════════════════════════════════════════════════════════════
if (!global.__xymApiStats) {
    global.__xymApiStats = {
        startedAt: Date.now(),
        totalCalls: 0,
        totalErrors: 0,
        rateLimitsHit: 0,
        byHost: {}
    };

    axios.interceptors.request.use((config) => {
        config.metadata = { startTime: Date.now() };
        return config;
    });

    const recordResponse = (resOrErr, isError = false) => {
        try {
            const cfg = resOrErr?.config || resOrErr?.response?.config;
            if (!cfg?.url) return;
            const host = new URL(cfg.url).hostname;
            const duration = cfg.metadata?.startTime ? Date.now() - cfg.metadata.startTime : 0;
            const status = resOrErr?.status || resOrErr?.response?.status || 0;

            const stats = global.__xymApiStats;
            stats.totalCalls += 1;
            if (isError) stats.totalErrors += 1;
            if (status === 429) stats.rateLimitsHit += 1;

            if (!stats.byHost[host]) {
                stats.byHost[host] = {
                    calls: 0,
                    errors: 0,
                    rateLimits: 0,
                    totalMs: 0,
                    lastStatus: status,
                    remaining: null,
                    limit: null
                };
            }
            const h = stats.byHost[host];
            h.calls += 1;
            if (isError) h.errors += 1;
            if (status === 429) h.rateLimits += 1;
            h.totalMs += duration;
            h.lastStatus = status;

            const headers = resOrErr?.headers || resOrErr?.response?.headers || {};
            if (headers['x-ratelimit-remaining-requests']) {
                h.remaining = headers['x-ratelimit-remaining-requests'];
            }
            if (headers['x-ratelimit-limit-requests']) {
                h.limit = headers['x-ratelimit-limit-requests'];
            }
        } catch (_) { }
    };

    axios.interceptors.response.use(
        (res) => { recordResponse(res, false); return res; },
        (err) => { recordResponse(err, true); return Promise.reject(err); }
    );
}

// ═══════════════════════════════════════════════════════════════════════════
//  LIVE PROBE HELPERS
// ═══════════════════════════════════════════════════════════════════════════
async function probeEndpoint(name, fn) {
    const t0 = Date.now();
    try {
        const detail = await fn();
        return { name, ok: true, ms: Date.now() - t0, detail };
    } catch (err) {
        const status = err?.response?.status;
        const msg = status === 429 ? '429 Rate Limited'
            : status === 401 || status === 403 ? `${status} Invalid/Expired Key`
                : status ? `HTTP ${status}`
                    : (err.code || 'Timeout/Offline');
        return { name, ok: false, ms: Date.now() - t0, detail: msg };
    }
}

cmd({
    pattern: 'api',
    alias: ['usage', 'apicheck', 'apis', 'limits'],
    react: '📊',
    desc: 'Check bot API keys, rate-limit usage, and live endpoint latency',
    category: 'owner',
    filename: __filename
},
    async (conn, mek, m, { from, isOwner, isSudo, reply }) => {
        if (!isOwner && !isSudo) {
            return reply('👑 This command is restricted to Owner / Sudo.');
        }

        await reply('📡 *Probing APIs & calculating live usage...*');

        const geminiKey = process.env.GEMINI_API_KEY || global.GEMINI_API_KEY;
        const openaiKey = process.env.OPENAI_API_KEY || global.OPENAI_API_KEY;

        const checks = [
            // 1. Gemini API
            probeEndpoint('Gemini AI', async () => {
                if (!geminiKey) throw { code: 'NO KEY SET' };
                const res = await axios.get(
                    `https://generativelanguage.googleapis.com/v1beta/models?key=${geminiKey}`,
                    { timeout: 8000 }
                );
                const count = res.data?.models?.length || 0;
                return `Active (${count} models)`;
            }),

            // 2. OpenAI API (if configured)
            probeEndpoint('OpenAI API', async () => {
                if (!openaiKey) throw { code: 'NO KEY SET' };
                const res = await axios.get('https://api.openai.com/v1/models', {
                    headers: { Authorization: `Bearer ${openaiKey}` },
                    timeout: 8000
                });
                const rem = res.headers['x-ratelimit-remaining-requests'];
                const lim = res.headers['x-ratelimit-limit-requests'];
                return rem && lim ? `Quota ${rem}/${lim} RPM` : 'Key Valid';
            }),

            // 3. Catbox Media Upload
            probeEndpoint('Catbox Host', async () => {
                await axios.head('https://catbox.moe', { timeout: 7000 });
                return 'Online';
            }),

            // 4. GitHub API (Public Rate Limit Header Check)
            probeEndpoint('GitHub API', async () => {
                const res = await axios.get('https://api.github.com/rate_limit', { timeout: 7000 });
                const core = res.data?.resources?.core;
                return core ? `${core.remaining}/${core.limit} req left` : 'Online';
            }),

            // 5. MongoDB Connection
            probeEndpoint('MongoDB DB', async () => {
                const state = mongoose.connection.readyState;
                if (state === 1) return 'Connected';
                throw { code: state === 2 ? 'Connecting' : 'Disconnected' };
            })
        ];

        const results = await Promise.all(checks);
        const stats = global.__xymApiStats;

        // Top 5 most-called external API hosts since boot
        const topHosts = Object.entries(stats.byHost)
            .sort((a, b) => b[1].calls - a[1].calls)
            .slice(0, 5);

        const ramUsed = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
        const ramTotal = (os.totalmem() / 1024 / 1024 / 1024).toFixed(1);

        let text = `╭── 〔 📊 *XYMBOT API & USAGE* 〕\n`;
        for (const r of results) {
            const icon = r.ok ? '✅' : '❌';
            text += `│ ${icon} *${r.name}:* ${r.detail} (${r.ms}ms)\n`;
        }
        text += `╰────────────────\n\n`;

        text += `╭── 〔 📈 *SESSION TELEMETRY* 〕\n`;
        text += `│ ◈ *Total API Calls :* ${stats.totalCalls}\n`;
        text += `│ ◈ *Failed Requests:* ${stats.totalErrors}\n`;
        text += `│ ◈ *429 Rate Limits:* ${stats.rateLimitsHit}\n`;
        text += `│ ◈ *RAM Usage      :* ${ramUsed} MB / ${ramTotal} GB\n`;
        text += `╰────────────────\n\n`;

        if (topHosts.length) {
            text += `╭── 〔 🌐 *TOP API HOSTS USED* 〕\n`;
            for (const [host, data] of topHosts) {
                const avgMs = data.calls ? Math.round(data.totalMs / data.calls) : 0;
                const quotaTag = data.remaining && data.limit ? ` | Quota: ${data.remaining}/${data.limit}` : '';
                const rlTag = data.rateLimits ? ` | ⚠️ 429x${data.rateLimits}` : '';
                text += `│ ◈ *${host}*\n`;
                text += `│    └ ${data.calls} req • ${avgMs}ms avg${quotaTag}${rlTag}\n`;
            }
            text += `╰────────────────\n\n`;
        }

        text += `💡 *Tip:* Gemini Free Tier resets daily at midnight PT (12:30 PM IST).`;

        await conn.sendMessage(from, { text }, { quoted: mek });
    });
const { cmd } = require('../command');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '../database/autostatus.json');

function getStatusCfg() {
    try {
        if (fs.existsSync(DB_PATH)) return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    } catch (_) { }
    return { enabled: false, react: true, emoji: '💚' };
}

function saveStatusCfg(cfg) {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(cfg, null, 2));
}

// Attach once to any socket passed into the command handler
function bindStatusWatcher(conn) {
    if (conn.__autoStatusBound) return;
    conn.__autoStatusBound = true;

    conn.ev.on('messages.upsert', async ({ messages }) => {
        const cfg = getStatusCfg();
        if (!cfg.enabled) return;

        for (const mek of messages) {
            if (mek.key?.remoteJid !== 'status@broadcast') continue;
            if (mek.key?.fromMe) continue;
            const participant = mek.key?.participant;
            if (!participant) continue;

            try {
                // 1. Mark status as viewed
                await conn.readMessages([mek.key]);

                // 2. Optionally send status reaction
                if (cfg.react && cfg.emoji) {
                    const myJid = conn.user?.id?.split(':')[0] + '@s.whatsapp.net';
                    await conn.sendMessage(
                        'status@broadcast',
                        { react: { key: mek.key, text: cfg.emoji } },
                        { statusJidList: [participant, myJid] }
                    );
                }
            } catch (_) { }
        }
    });
}

cmd({
    pattern: 'autostatus',
    alias: ['viewstatus', 'autoviewstatus'],
    react: '👁️‍🗨️',
    desc: 'Auto-view and auto-like contacts WhatsApp Statuses. Usage: .autostatus on/off/react/emoji <emoji>',
    category: 'owner',
    filename: __filename
},
    async (conn, mek, m, { args, isOwner, isSudo, reply }) => {
        bindStatusWatcher(conn);
        if (!isOwner && !isSudo) return reply('👑 Owner / Sudo only.');

        const cfg = getStatusCfg();
        const sub = (args[0] || '').toLowerCase();

        if (sub === 'on') {
            cfg.enabled = true;
            saveStatusCfg(cfg);
            return reply(`✅ *Auto-Status Viewer ENABLED*\n• Auto-React: ${cfg.react ? `ON (${cfg.emoji})` : 'OFF'}`);
        }
        if (sub === 'off') {
            cfg.enabled = false;
            saveStatusCfg(cfg);
            return reply('🛑 *Auto-Status Viewer DISABLED*');
        }
        if (sub === 'react') {
            const mode = (args[1] || '').toLowerCase();
            cfg.react = mode === 'on' ? true : mode === 'off' ? false : !cfg.react;
            saveStatusCfg(cfg);
            return reply(`💚 *Status Auto-React:* ${cfg.react ? `ON (${cfg.emoji})` : 'OFF'}`);
        }
        if (sub === 'emoji' && args[1]) {
            cfg.emoji = args[1];
            cfg.react = true;
            saveStatusCfg(cfg);
            return reply(`✅ *Status React Emoji set to:* ${cfg.emoji}`);
        }

        reply(
            `👁️‍🗨️ *AUTO-STATUS SETTINGS*\n\n` +
            `• *Status:* ${cfg.enabled ? '✅ ON' : '❌ OFF'}\n` +
            `• *Auto-Like:* ${cfg.react ? `✅ ON (${cfg.emoji})` : '❌ OFF'}\n\n` +
            `*Commands:*\n` +
            `• \`.autostatus on\` / \`off\`\n` +
            `• \`.autostatus react on/off\`\n` +
            `• \`.autostatus emoji 🔥\``
        );
    });

module.exports = { bindStatusWatcher };
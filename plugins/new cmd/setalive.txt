const { cmd } = require('../command');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '../database/alive_config.json');

function loadAliveConfig() {
    try {
        if (fs.existsSync(DB_PATH)) {
            const data = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
            if (data.aliveMsg) global.ALIVE_MSG = data.aliveMsg;
            return data;
        }
    } catch (_) {}
    return { aliveMsg: '' };
}

function saveAliveConfig(data) {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
    global.ALIVE_MSG = data.aliveMsg || '';
}

// Load saved template on startup
loadAliveConfig();

cmd({
    pattern: 'setalive',
    alias: ['alivemsg', 'editalive'],
    react: '✏️',
    desc: 'Customize the .alive message template. Use .setalive reset to restore default',
    category: 'owner',
    filename: __filename
},
async (conn, mek, m, { args, isOwner, isSudo, reply }) => {
    if (!isOwner && !isSudo) return reply('👑 Owner / Sudo only.');

    const text = args.join(' ').trim();
    if (!text) {
        return reply(
            `✏️ *SET ALIVE TEMPLATE*\n\n` +
            `*Usage:* \`.setalive <your text>\`\n` +
            `*Reset:* \`.setalive reset\`\n\n` +
            `*Supported Placeholders:*\n` +
            `• \`{user}\` — Sender name\n` +
            `• \`{bot}\` — Bot name\n` +
            `• \`{owner}\` — Owner name\n` +
            `• \`{uptime}\` — Running uptime\n` +
            `• \`{mode}\` — Public / Private\n` +
            `• \`{prefix}\` — Command prefix\n` +
            `• \`{ram}\` — RAM usage\n\n` +
            `*Example:*\n\`.setalive Hey {user}! {bot} is online 24/7 ⚡ | Uptime: {uptime}\``
        );
    }

    if (text.toLowerCase() === 'reset') {
        saveAliveConfig({ aliveMsg: '' });
        return reply('♻️ *.alive* message reset to default.');
    }

    saveAliveConfig({ aliveMsg: text });
    reply(`✅ *Custom .alive message saved!*\n\n*Preview:*\n${text}`);
});

cmd({
    pattern: 'getalive',
    react: '📄',
    desc: 'View current saved .alive template',
    category: 'owner',
    filename: __filename
},
async (conn, mek, m, { isOwner, isSudo, reply }) => {
    if (!isOwner && !isSudo) return reply('👑 Owner / Sudo only.');
    const cfg = loadAliveConfig();
    reply(cfg.aliveMsg
        ? `📄 *Current .alive Template:*\n\n${cfg.aliveMsg}`
        : '📄 Using default `.alive` message (no custom template set).');
});
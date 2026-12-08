const { cmd } = require('../command');

cmd({
    pattern: 'setbio',
    alias: ['setstatus', 'botbio'],
    react: '📝',
    desc: 'Update bot WhatsApp About/Bio (Owner only)',
    category: 'owner',
    filename: __filename
},
async (conn, mek, m, { q, isOwner, reply }) => {
    if (!isOwner) return reply('👑 Owner only.');
    if (!q) return reply('📝 *Usage:* `.setbio <new bio text>`');
    try {
        await conn.updateProfileStatus(q.trim());
        reply(`✅ *Bot Bio Updated:*\n"${q.trim()}"`);
    } catch (e) {
        reply('❌ Failed to update bio: ' + e.message);
    }
});

cmd({
    pattern: 'setpp',
    alias: ['setbotpp'],
    react: '🖼️',
    desc: 'Update bot profile picture by replying to an image (Owner only)',
    category: 'owner',
    filename: __filename
},
async (conn, mek, m, { isOwner, reply }) => {
    if (!isOwner) return reply('👑 Owner only.');
    const quoted = mek.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const imgMsg = quoted?.imageMessage || mek.message?.imageMessage;
    if (!imgMsg) return reply('🖼️ Reply to an *image* with `.setpp`');

    try {
        const { downloadContentFromMessage } = await import('@whiskeysockets/baileys');
        const stream = await downloadContentFromMessage(imgMsg, 'image');
        const chunks = [];
        for await (const c of stream) chunks.push(c);
        const buf = Buffer.concat(chunks);
        const myJid = conn.user?.id?.split(':')[0] + '@s.whatsapp.net';
        await conn.updateProfilePicture(myJid, buf);
        reply('✅ *Bot Profile Picture updated!*');
    } catch (e) {
        reply('❌ Failed to update PP: ' + e.message);
    }
});

cmd({
    pattern: 'blocklist',
    alias: ['blocked'],
    react: '🚫',
    desc: 'List all blocked numbers on the bot (Owner only)',
    category: 'owner',
    filename: __filename
},
async (conn, mek, m, { isOwner, reply }) => {
    if (!isOwner) return reply('👑 Owner only.');
    try {
        const list = await conn.fetchBlocklist();
        if (!list?.length) return reply('✅ No blocked numbers.');
        let text = `🚫 *BLOCKED NUMBERS (${list.length})*\n\n`;
        list.slice(0, 50).forEach((jid, i) => {
            text += `${i + 1}. +${jid.split('@')[0]}\n`;
        });
        reply(text);
    } catch (e) {
        reply('❌ Could not fetch blocklist: ' + e.message);
    }
});

const { cmd } = require('../command');

cmd({
    pattern: 'gcstatus',
    alias: ['groupstatus', 'gstatus'],
    react: '📢',
    desc: 'Post a quoted photo/video/text as a Group Status (Admins/Owner)',
    category: 'group',
    filename: __filename
},
async (conn, mek, m, { from, q, isGroup, isAdmins, isOwner, reply }) => {
    if (!isGroup) return reply('⚠️ Groups only.');
    if (!isAdmins && !isOwner) return reply('🛡️ Group Admins only.');

    const quoted = mek.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    if (!quoted && !q) {
        return reply('📢 Reply to an *image, video, or text* (or type `.gcstatus <text>`)');
    }

    try {
        const { downloadContentFromMessage } = await import('@whiskeysockets/baileys');
        if (quoted?.imageMessage) {
            const stream = await downloadContentFromMessage(quoted.imageMessage, 'image');
            const chunks = [];
            for await (const c of stream) chunks.push(c);
            await conn.sendMessage(from, {
                groupStatusMessage: { image: Buffer.concat(chunks), caption: q || quoted.imageMessage.caption || '' }
            });
            return reply('✅ *Group Status posted!*');
        }
        if (quoted?.videoMessage) {
            const stream = await downloadContentFromMessage(quoted.videoMessage, 'video');
            const chunks = [];
            for await (const c of stream) chunks.push(c);
            await conn.sendMessage(from, {
                groupStatusMessage: { video: Buffer.concat(chunks), caption: q || quoted.videoMessage.caption || '' }
            });
            return reply('✅ *Group Status posted!*');
        }
        const text = q || quoted?.conversation || quoted?.extendedTextMessage?.text;
        await conn.sendMessage(from, { groupStatusMessage: { text } });
        reply('✅ *Group Status posted!*');
    } catch (e) {
        reply('❌ Group Status failed: ' + e.message);
    }
});

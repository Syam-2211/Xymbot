const { cmd } = require('../command');

async function getDownloadContentFromMessage() {
    const { downloadContentFromMessage } = await import('@whiskeysockets/baileys');
    return downloadContentFromMessage;
}

cmd({
    pattern: 'tagadmin',
    alias: ['admin', 'admins', 'pingadmin'],
    react: '🛡️',
    desc: 'Mention all group admins in an emergency',
    category: 'group',
    filename: __filename
},
    async (conn, mek, m, { from, args, isGroup, pushname, reply }) => {
        if (!isGroup) return reply('⚠️ This command works in groups only.');

        try {
            const downloadContentFromMessage = await getDownloadContentFromMessage();
            const meta = await conn.groupMetadata(from);
            const admins = meta.participants.filter(p => p.admin === 'admin' || p.admin === 'superadmin');
            if (!admins.length) return reply('⚠️ No admins found in this group.');

            const mentions = admins.map(a => a.id);
            const reason = args.join(' ').trim() || 'Attention requested by ' + pushname;

            let text = `🛡️ *ADMIN ALERT*\n📝 *Note:* ${reason}\n\n`;
            text += admins.map(a => `• @${a.id.split('@')[0]}`).join('\n');

            await conn.sendMessage(from, { text, mentions }, { quoted: mek });
        } catch (err) {
            console.error('[TagAdmin Error]:', err);
            reply('❌ Failed to tag admins.');
        }
    });

cmd({
    pattern: 'totag',
    alias: ['mediatag', 'tagmedia'],
    react: '📢',
    desc: 'Reply to any sticker, photo, video, or audio to invisible-tag all members',
    category: 'group',
    filename: __filename
},
    async (conn, mek, m, { from, isGroup, isAdmins, isOwner, isSudo, reply }) => {
        if (!isGroup) return reply('⚠️ Groups only.');
        if (!isAdmins && !isOwner && !isSudo) return reply('🛡️ Group Admins only.');

        const quoted = mek.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        if (!quoted) return reply('📢 Reply to a *sticker, photo, video, audio, or text* with `.totag`');

        try {
            const downloadContentFromMessage = await getDownloadContentFromMessage();
            const meta = await conn.groupMetadata(from);
            const mentions = meta.participants.map(p => p.id);

            if (quoted.stickerMessage) {
                const stream = await downloadContentFromMessage(quoted.stickerMessage, 'sticker');
                const chunks = [];
                for await (const c of stream) chunks.push(c);
                return await conn.sendMessage(from, { sticker: Buffer.concat(chunks), mentions });
            }
            if (quoted.imageMessage) {
                const stream = await downloadContentFromMessage(quoted.imageMessage, 'image');
                const chunks = [];
                for await (const c of stream) chunks.push(c);
                return await conn.sendMessage(from, {
                    image: Buffer.concat(chunks),
                    caption: quoted.imageMessage.caption || '',
                    mentions
                });
            }
            if (quoted.videoMessage) {
                const stream = await downloadContentFromMessage(quoted.videoMessage, 'video');
                const chunks = [];
                for await (const c of stream) chunks.push(c);
                return await conn.sendMessage(from, {
                    video: Buffer.concat(chunks),
                    caption: quoted.videoMessage.caption || '',
                    mentions
                });
            }
            if (quoted.audioMessage) {
                const stream = await downloadContentFromMessage(quoted.audioMessage, 'audio');
                const chunks = [];
                for await (const c of stream) chunks.push(c);
                return await conn.sendMessage(from, {
                    audio: Buffer.concat(chunks),
                    mimetype: quoted.audioMessage.mimetype || 'audio/ogg; codecs=opus',
                    ptt: Boolean(quoted.audioMessage.ptt),
                    mentions
                });
            }

            const txt = quoted.conversation || quoted.extendedTextMessage?.text;
            if (txt) {
                return await conn.sendMessage(from, { text: txt, mentions });
            }

            reply('⚠️ Unsupported message type for `.totag`.');
        } catch (err) {
            console.error('[ToTag Error]:', err);
            reply('❌ Failed to send `.totag`.');
        }
    });
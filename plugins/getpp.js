const { cmd } = require('../command');

cmd({
    pattern: 'getpp',
    alias: ['pp', 'dp', 'avatar', 'grouppp'],
    react: '🖼️',
    desc: 'Fetch full-resolution profile picture of a user or group',
    category: 'tools',
    filename: __filename
},
    async (conn, mek, m, { from, sender, args, isGroup, reply }) => {
        try {
            const contextInfo = mek.message?.extendedTextMessage?.contextInfo;
            const mentioned = contextInfo?.mentionedJid?.[0];
            const quotedParticipant = contextInfo?.participant;
            const arg0 = (args[0] || '').trim().toLowerCase();

            let targetJid = sender;
            let label = 'Your';

            if ((arg0 === 'group' || arg0 === 'gc' || mek.body?.toLowerCase().includes('grouppp')) && isGroup) {
                targetJid = from;
                label = 'Group';
            } else if (mentioned) {
                targetJid = mentioned;
                label = `@${mentioned.split('@')[0]}'s`;
            } else if (quotedParticipant) {
                targetJid = quotedParticipant;
                label = `@${quotedParticipant.split('@')[0]}'s`;
            } else if (args[0] && /\d{7,15}/.test(args[0].replace(/\D/g, ''))) {
                const num = args[0].replace(/\D/g, '');
                targetJid = `${num}@s.whatsapp.net`;
                label = `+${num}'s`;
            }

            let ppUrl;
            try {
                // 'image' fetches full uncompressed HD resolution; 'preview' is low-res fallback
                ppUrl = await conn.profilePictureUrl(targetJid, 'image');
            } catch (_) {
                try {
                    ppUrl = await conn.profilePictureUrl(targetJid, 'preview');
                } catch (e) {
                    return reply(`🔒 Could not fetch ${label} profile picture (either hidden by privacy settings or no DP is set).`);
                }
            }

            const mentions = targetJid.endsWith('@s.whatsapp.net') ? [targetJid] : [];
            await conn.sendMessage(from, {
                image: { url: ppUrl },
                caption: `🖼️ *${label} Full-Res Profile Picture*`,
                mentions
            }, { quoted: mek });

        } catch (err) {
            console.error('[GetPP Error]:', err);
            reply('❌ Failed to fetch profile picture.');
        }
    });
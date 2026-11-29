const { cmd } = require('../command');

async function getDownloadContentFromMessage() {
    const { downloadContentFromMessage } = await import('@whiskeysockets/baileys');
    return downloadContentFromMessage;
}

function unwrapViewOnce(quoted) {
    if (!quoted) return null;

    // Standard Baileys view-once wrappers
    const voWrapper =
        quoted.viewOnceMessageV2?.message ||
        quoted.viewOnceMessageV2Extension?.message ||
        quoted.viewOnceMessage?.message ||
        quoted.ephemeralMessage?.message?.viewOnceMessageV2?.message ||
        quoted.ephemeralMessage?.message?.viewOnceMessage?.message;

    const target = voWrapper || quoted;

    if (target.imageMessage && (voWrapper || target.imageMessage.viewOnce)) {
        return { type: 'image', content: target.imageMessage };
    }
    if (target.videoMessage && (voWrapper || target.videoMessage.viewOnce)) {
        return { type: 'video', content: target.videoMessage };
    }
    if (target.audioMessage && (voWrapper || target.audioMessage.viewOnce)) {
        return { type: 'audio', content: target.audioMessage };
    }
    // WhatsApp Nov 2026 View-Once Text support
    if (voWrapper && (target.conversation || target.extendedTextMessage?.text)) {
        return {
            type: 'text',
            text: target.extendedTextMessage?.text || target.conversation
        };
    }

    return null;
}

async function streamToBuffer(mediaMsg, mediaType) {
    const downloadContentFromMessage = await getDownloadContentFromMessage();
    const stream = await downloadContentFromMessage(mediaMsg, mediaType);
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks);
}

cmd({
    pattern: 'vv',
    alias: ['viewonce', 'antivv'],
    react: '👁️',
    desc: 'Unlock view-once photo, video, audio, or text message',
    category: 'tools',
    filename: __filename
},
    async (conn, mek, m, { from, reply }) => {
        try {
            const contextInfo = mek.message?.extendedTextMessage?.contextInfo;
            const quoted = contextInfo?.quotedMessage;

            if (!quoted) {
                return reply('👁️ Reply to a *View-Once* photo, video, audio, or text with *.vv*');
            }

            const extracted = unwrapViewOnce(quoted);
            if (!extracted) {
                return reply('⚠️ That message is not a valid View-Once message (or WhatsApp withheld its payload on this linked session).');
            }

            if (extracted.type === 'text') {
                return await conn.sendMessage(from, {
                    text: `👁️ *View-Once Text Unlocked:*\n\n${extracted.text}`
                }, { quoted: mek });
            }

            const buffer = await streamToBuffer(extracted.content, extracted.type);
            const caption = extracted.content.caption
                ? `👁️ *View-Once Unlocked*\n\n${extracted.content.caption}`
                : '👁️ *View-Once Unlocked*';

            if (extracted.type === 'image') {
                await conn.sendMessage(from, { image: buffer, caption }, { quoted: mek });
            } else if (extracted.type === 'video') {
                await conn.sendMessage(from, { video: buffer, caption }, { quoted: mek });
            } else if (extracted.type === 'audio') {
                await conn.sendMessage(from, {
                    audio: buffer,
                    mimetype: extracted.content.mimetype || 'audio/ogg; codecs=opus',
                    ptt: Boolean(extracted.content.ptt)
                }, { quoted: mek });
            }
        } catch (err) {
            console.error('[VV Error]:', err);
            reply('❌ Failed to unlock View-Once message. It may have expired or been withheld by WhatsApp.');
        }
    });
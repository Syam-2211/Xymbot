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

    if (target.imageMessage) {
        return { type: 'image', content: target.imageMessage };
    }
    if (target.videoMessage) {
        return { type: 'video', content: target.videoMessage };
    }
    if (target.audioMessage) {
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

async function streamToBuffer(mediaMsg, mediaType, conn, fullMek) {
    try {
        const downloadContentFromMessage = await getDownloadContentFromMessage();
        const stream = await downloadContentFromMessage(mediaMsg, mediaType);
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        const buf = Buffer.concat(chunks);
        if (buf.length > 0) return buf;
    } catch (_) {}

    if (conn && fullMek) {
        const { downloadMediaMessage } = await import('@whiskeysockets/baileys');
        const buf = await downloadMediaMessage(fullMek, 'buffer', {}, { reuploadRequest: conn.updateMediaMessage });
        if (buf && buf.length > 0) return buf;
    }
    throw new Error('Empty media buffer');
}

if (!global.__vvCache) global.__vvCache = new Map();

function ensureVvCache(conn) {
    if (conn.__vvCacheBound) return;
    conn.__vvCacheBound = true;
    conn.ev.on('messages.upsert', async ({ messages }) => {
        for (const msg of messages) {
            try {
                const id = msg.key?.id;
                const mContent = msg.message;
                if (!id || !mContent) continue;
                const extracted = unwrapViewOnce(mContent);
                if (!extracted || extracted.type === 'text') continue;
                const isVo = !!(mContent.viewOnceMessageV2 || mContent.viewOnceMessageV2Extension || mContent.viewOnceMessage || extracted.content?.viewOnce);
                if (!isVo) continue;
                const buf = await streamToBuffer(extracted.content, extracted.type);
                if (buf && buf.length > 0) {
                    if (global.__vvCache.size >= 100) {
                        const firstKey = global.__vvCache.keys().next().value;
                        global.__vvCache.delete(firstKey);
                    }
                    global.__vvCache.set(id, { type: extracted.type, buffer: buf, caption: extracted.content.caption || '', mimetype: extracted.content.mimetype });
                }
            } catch (_) {}
        }
    });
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
        ensureVvCache(conn);
        try {
            const contextInfo = mek.message?.extendedTextMessage?.contextInfo;
            const quoted = contextInfo?.quotedMessage;
            const stanzaId = contextInfo?.stanzaId;

            if (!quoted) {
                return reply('👁️ Reply to a *View-Once* photo, video, audio, or text with *.vv*');
            }

            // 1. Check cached view-once media first (works even if already opened!)
            if (stanzaId && global.__vvCache.has(stanzaId)) {
                const cached = global.__vvCache.get(stanzaId);
                const cap = cached.caption ? `👁️ *View-Once Unlocked*\n\n${cached.caption}` : '👁️ *View-Once Unlocked*';
                if (cached.type === 'image') return await conn.sendMessage(from, { image: cached.buffer, caption: cap }, { quoted: mek });
                if (cached.type === 'video') return await conn.sendMessage(from, { video: cached.buffer, caption: cap }, { quoted: mek });
                if (cached.type === 'audio') return await conn.sendMessage(from, { audio: cached.buffer, mimetype: cached.mimetype || 'audio/ogg; codecs=opus', ptt: true }, { quoted: mek });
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

            const buffer = await streamToBuffer(extracted.content, extracted.type, conn, {
                key: { remoteJid: from, id: stanzaId || mek.key.id, fromMe: false },
                message: quoted
            });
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
module.exports = { ensureVvCache };

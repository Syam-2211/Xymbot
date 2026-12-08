const { cmd } = require('../command');
const sharp = require('sharp');

async function getQuotedImg(mek) {
    const quoted = mek.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const imgMsg = quoted?.imageMessage || mek.message?.imageMessage;
    if (!imgMsg) return null;
    const { downloadContentFromMessage } = await import('@whiskeysockets/baileys');
    const stream = await downloadContentFromMessage(imgMsg, 'image');
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    return Buffer.concat(chunks);
}

cmd({
    pattern: 'blur',
    react: '🌫️',
    desc: 'Apply blur effect to a quoted image',
    category: 'canvas',
    filename: __filename
},
async (conn, mek, m, { from, reply }) => {
    const buf = await getQuotedImg(mek);
    if (!buf) return reply('🖼️ Reply to an image with `.blur`');
    const out = await sharp(buf).blur(8).jpeg().toBuffer();
    await conn.sendMessage(from, { image: out, caption: `🌫️ *Blurred* • ${global.botName || 'XYMBOT'}` }, { quoted: mek });
});

cmd({
    pattern: 'invert',
    react: '🎞️',
    desc: 'Invert colors of a quoted image',
    category: 'canvas',
    filename: __filename
},
async (conn, mek, m, { from, reply }) => {
    const buf = await getQuotedImg(mek);
    if (!buf) return reply('🖼️ Reply to an image with `.invert`');
    const out = await sharp(buf).negate({ alpha: false }).jpeg().toBuffer();
    await conn.sendMessage(from, { image: out, caption: `🎞️ *Inverted* • ${global.botName || 'XYMBOT'}` }, { quoted: mek });
});

cmd({
    pattern: 'grayscale',
    alias: ['bw', 'greyscale'],
    react: '🖤',
    desc: 'Convert a quoted image to black & white',
    category: 'canvas',
    filename: __filename
},
async (conn, mek, m, { from, reply }) => {
    const buf = await getQuotedImg(mek);
    if (!buf) return reply('🖼️ Reply to an image with `.grayscale`');
    const out = await sharp(buf).grayscale().jpeg().toBuffer();
    await conn.sendMessage(from, { image: out, caption: `🖤 *Grayscale* • ${global.botName || 'XYMBOT'}` }, { quoted: mek });
});

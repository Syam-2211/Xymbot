const { cmd } = require('../command');
const axios = require('axios');
const FormData = require('form-data');

async function getQuotedImageBuffer(mek) {
    const { downloadContentFromMessage } = await import('@whiskeysockets/baileys');
    const quoted = mek.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const target = quoted?.imageMessage ? quoted : (mek.message?.imageMessage ? mek.message : null);
    if (!target?.imageMessage) return null;

    const stream = await downloadContentFromMessage(target.imageMessage, 'image');
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks);
}

cmd({
    pattern: 'upscale',
    alias: ['hd', 'enhance', 'remini'],
    react: '✨',
    desc: 'Upscale and sharpen a blurry image to HD',
    category: 'ai',
    filename: __filename
},
    async (conn, mek, m, { from, reply }) => {
        try {
            const imgBuf = await getQuotedImageBuffer(mek);
            if (!imgBuf) return reply('📸 Reply to a photo with *.upscale* or *.hd*');

            await reply('⏳ *Enhancing image to HD...*');

            // Primary: API Indonesia 2x Upscale (if key configured)
            if (process.env.API_INDONESIA_KEY) {
                const dataUri = `data:image/jpeg;base64,${imgBuf.toString('base64')}`;
                const sub = await axios.post(
                    'https://use.apiindonesia.id/api/v1/image/upscale/2x',
                    { image: dataUri },
                    { headers: { 'x-api-key': process.env.API_INDONESIA_KEY }, timeout: 25000 }
                );
                const jobId = sub.data?.data?.id;
                if (jobId) {
                    for (let i = 0; i < 10; i++) {
                        await new Promise(r => setTimeout(r, 2500));
                        const st = await axios.get(`https://use.apiindonesia.id/api/v1/image/jobs/${jobId}`, {
                            headers: { 'x-api-key': process.env.API_INDONESIA_KEY }
                        });
                        if (st.data?.data?.status === 'succeeded' && st.data?.data?.download_url) {
                            const out = await axios.get(st.data.data.download_url, {
                                headers: { 'x-api-key': process.env.API_INDONESIA_KEY },
                                responseType: 'arraybuffer'
                            });
                            return await conn.sendMessage(from, {
                                image: Buffer.from(out.data),
                                caption: '✨ *Upscaled to HD (2x)*'
                            }, { quoted: mek });
                        }
                    }
                }
            }

            // Fallback: Free public Real-ESRGAN / Remini mirror endpoints
            const endpoints = [
                async () => {
                    const form = new FormData();
                    form.append('image', imgBuf, { filename: 'input.jpg', contentType: 'image/jpeg' });
                    const res = await axios.post('https://api.siputzx.my.id/api/iloveimg/upscale', form, {
                        headers: form.getHeaders(),
                        responseType: 'arraybuffer',
                        timeout: 30000
                    });
                    return Buffer.from(res.data);
                },
                async () => {
                    const form = new FormData();
                    form.append('file', imgBuf, { filename: 'input.jpg', contentType: 'image/jpeg' });
                    const res = await axios.post('https://api.ryzendesu.vip/api/ai/remini', form, {
                        headers: form.getHeaders(),
                        responseType: 'arraybuffer',
                        timeout: 30000
                    });
                    return Buffer.from(res.data);
                }
            ];

            let resultBuf = null;
            for (const fn of endpoints) {
                try {
                    const buf = await fn();
                    if (buf && buf.length > 2000) {
                        resultBuf = buf;
                        break;
                    }
                } catch (_) { }
            }

            if (!resultBuf) return reply('❌ Upscale servers are busy right now. Try again in a moment.');

            await conn.sendMessage(from, {
                image: resultBuf,
                caption: '✨ *HD Upscale Complete*'
            }, { quoted: mek });
        } catch (err) {
            console.error('[Upscale Error]:', err);
            reply('❌ Failed to upscale image.');
        }
    });
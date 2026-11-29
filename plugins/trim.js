const { cmd } = require('../command');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

async function getDownloadContentFromMessage() {
    const { downloadContentFromMessage } = await import('@whiskeysockets/baileys');
    return downloadContentFromMessage;
}

function runFfmpeg(args) {
    return new Promise((resolve, reject) => {
        execFile('ffmpeg', args, (err) => (err ? reject(err) : resolve()));
    });
}

function isValidTimestamp(str) {
    return /^(\d+:)?[0-5]?\d(\.\d+)?$/.test(str) || /^\d+(\.\d+)?$/.test(str);
}

async function getQuotedMedia(mek) {
    const downloadContentFromMessage = await getDownloadContentFromMessage();
    const quoted = mek.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const msg = quoted || mek.message;
    if (msg?.videoMessage) {
        const stream = await downloadContentFromMessage(msg.videoMessage, 'video');
        const chunks = [];
        for await (const c of stream) chunks.push(c);
        return { buffer: Buffer.concat(chunks), type: 'video', ext: 'mp4' };
    }
    if (msg?.audioMessage) {
        const stream = await downloadContentFromMessage(msg.audioMessage, 'audio');
        const chunks = [];
        for await (const c of stream) chunks.push(c);
        return { buffer: Buffer.concat(chunks), type: 'audio', ext: 'mp3' };
    }
    return null;
}

cmd({
    pattern: 'trim',
    alias: ['cut', 'clip', 'cropmedia'],
    react: '✂️',
    desc: 'Trim video or audio for edits/status. Usage: .trim 0:15 0:45',
    category: 'tools',
    filename: __filename
},
    async (conn, mek, m, { from, args, reply }) => {
        const tmpDir = os.tmpdir();
        const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        let inFile = null;
        let outFile = null;

        try {
            if (args.length < 2) {
                return reply('✂️ *Usage:* Reply to a video or audio with:\n`.trim <start> <end>`\n*Example:* `.trim 0:10 0:40` or `.trim 15 45`');
            }

            const [start, end] = args;
            if (!isValidTimestamp(start) || !isValidTimestamp(end)) {
                return reply('⚠️ Invalid timestamp format. Use `SS` (e.g. `15`) or `MM:SS` (e.g. `0:15`).');
            }

            const media = await getQuotedMedia(mek);
            if (!media) return reply('🎬 Reply to a *video or audio* message to trim it.');

            await reply(`✂️ *Trimming ${media.type} (${start} → ${end})...*`);

            inFile = path.join(tmpDir, `trim_in_${id}.${media.ext}`);
            outFile = path.join(tmpDir, `trim_out_${id}.${media.ext}`);
            fs.writeFileSync(inFile, media.buffer);

            if (media.type === 'video') {
                // Re-encode cleanly so keyframes align accurately for WhatsApp Status
                await runFfmpeg([
                    '-y', '-ss', start, '-to', end,
                    '-i', inFile,
                    '-c:v', 'libx264', '-preset', 'fast', '-crf', '23',
                    '-c:a', 'aac', '-b:a', '128k',
                    '-movflags', '+faststart',
                    outFile
                ]);
                const outBuf = fs.readFileSync(outFile);
                await conn.sendMessage(from, {
                    video: outBuf,
                    caption: `✂️ *Trimmed Clip* (${start} → ${end})`
                }, { quoted: mek });
            } else {
                await runFfmpeg([
                    '-y', '-ss', start, '-to', end,
                    '-i', inFile,
                    '-vn', '-acodec', 'libmp3lame', '-b:a', '192k',
                    outFile
                ]);
                const outBuf = fs.readFileSync(outFile);
                await conn.sendMessage(from, {
                    audio: outBuf,
                    mimetype: 'audio/mpeg',
                    ptt: false
                }, { quoted: mek });
            }
        } catch (err) {
            console.error('[Trim Error]:', err);
            reply('❌ Failed to trim media. Make sure `end` is greater than `start`.');
        } finally {
            try { if (inFile && fs.existsSync(inFile)) fs.unlinkSync(inFile); } catch (_) { }
            try { if (outFile && fs.existsSync(outFile)) fs.unlinkSync(outFile); } catch (_) { }
        }
    });
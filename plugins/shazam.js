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

async function getMediaBuffer(mek) {
    const downloadContentFromMessage = await getDownloadContentFromMessage();
    const quoted = mek.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const msg = quoted || mek.message;
    if (msg?.videoMessage) {
        const stream = await downloadContentFromMessage(msg.videoMessage, 'video');
        const chunks = [];
        for await (const c of stream) chunks.push(c);
        return { buffer: Buffer.concat(chunks), ext: 'mp4' };
    }
    if (msg?.audioMessage) {
        const stream = await downloadContentFromMessage(msg.audioMessage, 'audio');
        const chunks = [];
        for await (const c of stream) chunks.push(c);
        return { buffer: Buffer.concat(chunks), ext: 'ogg' };
    }
    return null;
}

cmd({
    pattern: 'shazam',
    alias: ['findsong', 'whatsong', 'identify'],
    react: '🎵',
    desc: 'Identify the song playing in a video, reel, or voice note',
    category: 'search',
    filename: __filename
},
    async (conn, mek, m, { from, reply }) => {
        const tmpDir = os.tmpdir();
        const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        let inFile = null;
        let pcmFile = null;

        try {
            const media = await getMediaBuffer(mek);
            if (!media) return reply('🎶 Reply to a *video, Reel, audio, or voice note* with *.shazam*');

            await reply('🎧 *Listening & fingerprinting audio...*');

            inFile = path.join(tmpDir, `shazam_in_${id}.${media.ext}`);
            pcmFile = path.join(tmpDir, `shazam_${id}.pcm`);
            fs.writeFileSync(inFile, media.buffer);

            // Extract first 12 seconds as raw 16kHz 16-bit mono PCM
            await runFfmpeg([
                '-y', '-i', inFile,
                '-t', '12',
                '-ar', '16000',
                '-ac', '1',
                '-f', 's16le',
                pcmFile
            ]);

            const { Shazam, s16LEToSamplesArray } = await import('shazam-api');
            const shazam = new Shazam();
            const pcmData = fs.readFileSync(pcmFile);
            const samples = s16LEToSamplesArray(pcmData);
            const result = await shazam.recognizeSong(samples);

            const track = result?.track;
            if (!track) return reply('❌ Could not recognize any song in that clip. Try a cleaner audio section.');

            const title = track.title || 'Unknown Title';
            const artist = track.subtitle || 'Unknown Artist';
            const album = track.sections?.[0]?.metadata?.find(x => x.title === 'Album')?.text || 'N/A';
            const release = track.sections?.[0]?.metadata?.find(x => x.title === 'Released')?.text || 'N/A';
            const cover = track.images?.coverarthq || track.images?.coverart || null;
            const shazamUrl = track.url || '';

            const caption =
                `🎵 *SONG IDENTIFIED*\n\n` +
                `📌 *Title   :* ${title}\n` +
                `🎤 *Artist  :* ${artist}\n` +
                `💿 *Album   :* ${album}\n` +
                `📅 *Released:* ${release}\n` +
                (shazamUrl ? `🔗 *Shazam  :* ${shazamUrl}\n` : '') +
                `\n💡 *Download MP3:* \`.play ${title} ${artist}\``;

            if (cover) {
                await conn.sendMessage(from, { image: { url: cover }, caption }, { quoted: mek });
            } else {
                await reply(caption);
            }
        } catch (err) {
            console.error('[Shazam Error]:', err);
            reply('❌ Audio recognition failed. Make sure `shazam-api` and `ffmpeg` are installed.');
        } finally {
            try { if (inFile && fs.existsSync(inFile)) fs.unlinkSync(inFile); } catch (_) { }
            try { if (pcmFile && fs.existsSync(pcmFile)) fs.unlinkSync(pcmFile); } catch (_) { }
        }
    });
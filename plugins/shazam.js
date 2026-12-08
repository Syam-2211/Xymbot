const { cmd } = require('../command');
const axios = require('axios');
const FormData = require('form-data');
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
    category: 'ai',
    filename: __filename
},
async (conn, mek, m, { from, reply }) => {
    const tmpDir = os.tmpdir();
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    let inFile = null;
    let mp3File = null;

    try {
        const media = await getMediaBuffer(mek);
        if (!media) return reply('🎶 Reply to a *video, Reel, audio, or voice note* with *.shazam*');

        await reply('🎧 *Listening & identifying song...*');

        inFile = path.join(tmpDir, `shazam_in_${id}.${media.ext}`);
        mp3File = path.join(tmpDir, `shazam_${id}.mp3`);
        fs.writeFileSync(inFile, media.buffer);

        // Trim first 15 seconds to a lightweight MP3 for fast AudD.io upload
        await runFfmpeg(['-y', '-i', inFile, '-t', '15', '-vn', '-acodec', 'libmp3lame', '-b:a', '128k', mp3File]);

        const apiKey = process.env.AUDD_API_KEY || '7ea408bffe1f6ec47a278b53e5d63f3b';
        const form = new FormData();
        form.append('api_token', apiKey);
        form.append('file', fs.createReadStream(mp3File));
        form.append('return', 'apple_music,spotify');

        const { data } = await axios.post('https://api.audd.io/', form, {
            headers: form.getHeaders(),
            timeout: 25000
        });

        if (data?.status !== 'success' || !data?.result) {
            return reply('❌ Could not recognize any song in that clip. Try a clearer audio section.');
        }

        const r = data.result;
        const title = r.title || 'Unknown Title';
        const artist = r.artist || 'Unknown Artist';
        const album = r.album || 'N/A';
        const release = r.release_date || 'N/A';
        const songUrl = r.song_link || r.spotify?.external_urls?.spotify || '';
        const cover = r.spotify?.album?.images?.[0]?.url || null;

        const caption =
            `🎵 *SONG IDENTIFIED*\n\n` +
            `📌 *Title   :* ${title}\n` +
            `🎤 *Artist  :* ${artist}\n` +
            `💿 *Album   :* ${album}\n` +
            `📅 *Released:* ${release}\n` +
            (songUrl ? `🔗 *Link    :* ${songUrl}\n` : '') +
            `\n💡 *Download MP3:* \`.play ${title} ${artist}\``;

        if (cover) {
            await conn.sendMessage(from, { image: { url: cover }, caption }, { quoted: mek });
        } else {
            await reply(caption);
        }
    } catch (err) {
        console.error('[Shazam Error]:', err);
        reply('❌ Song recognition failed: ' + err.message);
    } finally {
        try { if (inFile && fs.existsSync(inFile)) fs.unlinkSync(inFile); } catch (_) {}
        try { if (mp3File && fs.existsSync(mp3File)) fs.unlinkSync(mp3File); } catch (_) {}
    }
});

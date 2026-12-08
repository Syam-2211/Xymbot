const { cmd } = require('../command');
const yts = require('yt-search');
const axios = require('axios');
const { downloadBuffer, ytdlpDownload, cobaltDownload, nabeesAioDownload } = require('../lib/dlHelper');

async function getAudioApiBuffer(url) {
    const apis = [
        `https://api.vreden.web.id/api/ytmp3?url=${encodeURIComponent(url)}`,
        `https://api.davidcyriltech.my.id/download/ytmp3?url=${encodeURIComponent(url)}`,
        `https://api.siputzx.my.id/api/d/ytmp3?url=${encodeURIComponent(url)}`,
        `https://api.nexray.web.id/downloader/ytmp3?url=${encodeURIComponent(url)}`,
        `https://api.giftedtech.my.id/api/download/dlmp3?apikey=gifted&url=${encodeURIComponent(url)}`
    ];
    for (const api of apis) {
        try {
            const { data } = await axios.get(api, { timeout: 15000 });
            const dl = data?.result?.download?.url || data?.result?.downloadUrl || data?.result?.url || data?.result?.download_url || data?.data?.download || data?.data?.dl || data?.result?.download;
            if (dl) return await downloadBuffer(dl);
        } catch (_) {}
    }
    return null;
}

cmd({
    pattern: "play",
    alias: ["song", "music", "ytmp3"],
    react: "🎶",
    desc: global.LANG?.scrapers?.SONG_DESC || "Download a song",
    category: "scrapers",
    filename: __filename
},
async (conn, mek, m, { from, q, reply }) => {
    try {
        if (!q) return reply(global.LANG?.scrapers?.NEED_TEXT_SONG || "Please provide a song name or YouTube link!");

        await reply(global.LANG?.scrapers?.SEARCHING || "🔍 Searching...");

        const isUrl = /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(q);
        let url = q;
        let title = "YouTube Audio";
        let duration = "";
        let views = "";
        let thumb = null;

        if (!isUrl) {
            const search = await yts(q);
            const data = search.all?.[0];
            if (!data) return reply("❌ No results found for your query.");
            url = data.url;
            title = data.title;
            duration = data.timestamp;
            views = data.views;
            thumb = data.thumbnail;
        }

        const caption = [
            `*${global.LANG?.scrapers?.YTS_RESULTS || "YOUTUBE DOWNLOADER"}*`,
            ``,
            `*Title:* ${title}`,
            duration ? `*Duration:* ${duration}` : null,
            views ? `*Views:* ${views}` : null,
            `*URL:* ${url}`,
            ``,
            `*${global.LANG?.scrapers?.UPLOADING_SONG || "Downloading audio..."}*`
        ].filter(Boolean).join('\n');

        if (thumb) {
            await conn.sendMessage(from, { image: { url: thumb }, caption }, { quoted: mek }).catch(() => {});
        } else {
            await reply(caption);
        }

        let audioBuf = null;

        // Attempt 1: yt-dlp (youtube-dl-exec)
        try {
            audioBuf = await ytdlpDownload(url, { audioOnly: true });
        } catch (e) {
            console.warn('[Play] yt-dlp failed:', e.message);
        }

        // Attempt 2: Cobalt API
        if (!audioBuf) {
            try {
                audioBuf = await cobaltDownload(url, { isAudio: true });
            } catch (e) {
                console.warn('[Play] Cobalt failed:', e.message);
            }
        }

        // Attempt 3: NabeesTech AIO API
        if (!audioBuf) {
            try {
                audioBuf = await nabeesAioDownload(url);
            } catch (e) {
                console.warn('[Play] Nabees AIO failed:', e.message);
            }
        }

        // Attempt 4: Fallback APIs (downloaded as Buffer)
        if (!audioBuf) {
            audioBuf = await getAudioApiBuffer(url);
        }

        if (!audioBuf) {
            return reply("❌ Could not download audio right now. All download servers are busy or blocked.");
        }

        await conn.sendMessage(from, {
            audio: audioBuf,
            mimetype: "audio/mpeg",
            ptt: false
        }, { quoted: mek });

    } catch (e) {
        console.error('[Play Error]:', e);
        reply("❌ Error: " + e.message);
    }
});

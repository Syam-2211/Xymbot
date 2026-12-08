const { cmd } = require('../command');
const yts = require('yt-search');
const axios = require('axios');
const { downloadBuffer, ytdlpDownload, cobaltDownload, nabeesAioDownload } = require('../lib/dlHelper');

async function getVideoApiBuffer(url) {
    const apis = [
        `https://api.vreden.web.id/api/ytmp4?url=${encodeURIComponent(url)}`,
        `https://api.davidcyriltech.my.id/download/ytmp4?url=${encodeURIComponent(url)}`,
        `https://api.siputzx.my.id/api/d/ytmp4?url=${encodeURIComponent(url)}`,
        `https://api.nexray.web.id/downloader/ytmp4?url=${encodeURIComponent(url)}`,
        `https://api.giftedtech.my.id/api/download/dlmp4?apikey=gifted&url=${encodeURIComponent(url)}`
    ];
    for (const api of apis) {
        try {
            const { data } = await axios.get(api, { timeout: 20000 });
            const dl = data?.result?.download?.url || data?.result?.downloadUrl || data?.result?.url || data?.result?.download_url || data?.data?.download || data?.data?.dl || data?.result?.download;
            if (dl) return await downloadBuffer(dl);
        } catch (_) {}
    }
    return null;
}

cmd({
    pattern: "video",
    alias: ["mp4", "v", "ytv", "ytmp4"],
    react: "🎥",
    desc: global.LANG?.scrapers?.VIDEO_DESC || "Download a video",
    category: "scrapers",
    filename: __filename
},
async (conn, mek, m, { from, q, reply }) => {
    try {
        if (!q) return reply(global.LANG?.scrapers?.NEED_VIDEO || "Please provide a video name or YouTube link!");

        await reply(global.LANG?.scrapers?.SEARCHING || "🔍 Searching...");

        const isUrl = /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(q);
        let url = q;
        let title = "YouTube Video";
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
            `*${global.LANG?.scrapers?.YTS_RESULTS || "YOUTUBE VIDEO DOWNLOADER"}*`,
            ``,
            `*Title:* ${title}`,
            duration ? `*Duration:* ${duration}` : null,
            views ? `*Views:* ${views}` : null,
            `*URL:* ${url}`,
            ``,
            `*${global.LANG?.scrapers?.UPLOADING_SONG || "Downloading video..."}*`
        ].filter(Boolean).join('\n');

        if (thumb) {
            await conn.sendMessage(from, { image: { url: thumb }, caption }, { quoted: mek }).catch(() => {});
        } else {
            await reply(caption);
        }

        let videoBuf = null;

        // Attempt 1: yt-dlp (youtube-dl-exec)
        try {
            videoBuf = await ytdlpDownload(url, { audioOnly: false });
        } catch (e) {
            console.warn('[Video] yt-dlp failed:', e.message);
        }

        // Attempt 2: Cobalt API
        if (!videoBuf) {
            try {
                videoBuf = await cobaltDownload(url, { isAudio: false });
            } catch (e) {
                console.warn('[Video] Cobalt failed:', e.message);
            }
        }

        // Attempt 3: NabeesTech AIO API
        if (!videoBuf) {
            try {
                videoBuf = await nabeesAioDownload(url);
            } catch (e) {
                console.warn('[Video] Nabees AIO failed:', e.message);
            }
        }

        // Attempt 4: Fallback APIs (downloaded as Buffer)
        if (!videoBuf) {
            videoBuf = await getVideoApiBuffer(url);
        }

        if (!videoBuf) {
            return reply("❌ Could not download video right now. All download servers are busy or blocked.");
        }

        await conn.sendMessage(from, {
            video: videoBuf,
            mimetype: "video/mp4",
            caption: `🎥 *${title}*`
        }, { quoted: mek });

    } catch (e) {
        console.error('[Video Error]:', e);
        reply("❌ Error: " + e.message);
    }
});

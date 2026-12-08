const axios = require('axios');
const fs = require('fs');
const path = require('path');
const os = require('os');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/**
 * Download a URL into a Buffer with browser headers & redirect support.
 */
async function downloadBuffer(url, extraHeaders = {}, timeout = 45000) {
    const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout,
        maxRedirects: 5,
        headers: { 'User-Agent': UA, ...extraHeaders }
    });
    const buf = Buffer.from(res.data);
    if (!buf || buf.length < 512) throw new Error('Downloaded file is empty or too small');
    return buf;
}

/**
 * Download audio or video using youtube-dl-exec (yt-dlp).
 * Returns a Buffer.
 */
async function ytdlpDownload(url, { audioOnly = false } = {}) {
    const youtubedl = require('youtube-dl-exec');
    const tmpDir = os.tmpdir();
    const id = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const outTemplate = path.join(tmpDir, `${id}.%(ext)s`);

    const flags = {
        output: outTemplate,
        noPlaylist: true,
        noWarnings: true,
        noCheckCertificates: true,
        geoBypass: true,
        maxFilesize: '80M'
    };

    const localCookies = path.join(__dirname, 'cookies.txt');
    if (process.env.YT_COOKIES) {
        const envCookiesPath = path.join(tmpDir, 'yt_env_cookies.txt');
        fs.writeFileSync(envCookiesPath, process.env.YT_COOKIES);
        flags.cookies = envCookiesPath;
    } else if (fs.existsSync(localCookies)) {
        flags.cookies = localCookies;
    }

    if (audioOnly) {
        flags.extractAudio = true;
        flags.audioFormat = 'mp3';
        flags.audioQuality = '128K';
        flags.format = 'bestaudio/best';
    } else {
        flags.format = 'bestvideo[height<=720]+bestaudio/best[height<=720]/best';
        flags.mergeOutputFormat = 'mp4';
    }

    await youtubedl(url, flags);

    const files = fs.readdirSync(tmpDir).filter(f => f.startsWith(id));
    if (!files.length) throw new Error('yt-dlp produced no output file');

    const filePath = path.join(tmpDir, files[0]);
    try {
        const buf = fs.readFileSync(filePath);
        if (!buf || buf.length < 1024) throw new Error('yt-dlp output file too small');
        return buf;
    } finally {
        for (const f of files) {
            try { fs.unlinkSync(path.join(tmpDir, f)); } catch (_) {}
        }
    }
}

/**
 * Fallback downloader using public Cobalt API instances.
 */
async function cobaltDownload(url, { isAudio = false } = {}) {
    const instances = [
        'https://api.cobalt.tools/',
        'https://cobalt-api.kwiatekmiki.com/'
    ];
    const body = {
        url,
        downloadMode: isAudio ? 'audio' : 'auto',
        audioFormat: 'mp3',
        videoQuality: '720'
    };
    for (const endpoint of instances) {
        try {
            const { data } = await axios.post(endpoint, body, {
                timeout: 20000,
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                    'User-Agent': UA
                }
            });
            const dlUrl = data?.url || data?.picker?.[0]?.url;
            if (dlUrl) return await downloadBuffer(dlUrl);
        } catch (_) {}
    }
    return null;
}

/**
 * Fallback downloader using NabeesTech AIO API (from FEI-XMD).
 */
async function nabeesAioDownload(url) {
    const key = String(process.env.NABEES_API_KEY || '').trim();
    const headers = { 'User-Agent': UA };
    if (key) headers['x-api-key'] = key;

    const { data } = await axios.get('https://apis.nabeestech.com/api/v1/download/aio', {
        params: { url },
        headers,
        timeout: 25000
    });
    const payload = data?.data?.data || data?.data || data?.result || data || {};
    const dlUrl =
        payload?.url ||
        payload?.download_url ||
        payload?.downloadUrl ||
        payload?.video ||
        payload?.audio ||
        payload?.medias?.[0]?.url ||
        payload?.links?.[0]?.url;
    if (!dlUrl) return null;
    return await downloadBuffer(dlUrl);
}

module.exports = { downloadBuffer, ytdlpDownload, cobaltDownload, nabeesAioDownload };

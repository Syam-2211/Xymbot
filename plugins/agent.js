const { cmd, commands } = require('../command');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { exec } = require('child_process');

const MENU_PATH = path.join(__dirname, 'menu.js');
const PLUGINS_DIR = __dirname;

const SYSTEM_PROMPT = `You are an expert Node.js developer building WhatsApp bot plugins for XYMBOT (Baileys v7 CommonJS).
Return ONLY raw, valid CommonJS JavaScript code (no markdown fences, no explanations).

STRICT RULES FOR XYMBOT PLUGINS:
1. Start with: const { cmd } = require('../command');
2. NEVER use top-level require('@whiskeysockets/baileys') because Baileys v7 is ESM. Always use:
   const { downloadContentFromMessage } = await import('@whiskeysockets/baileys'); inside async functions if needed.
3. Available packages: axios, fs, path, os, child_process, crypto, yt-search, sharp, form-data.
4. Command registration format:
cmd({
    pattern: "commandname",
    alias: ["alt1"],
    react: "⚡",
    desc: "Short description",
    category: "tools", // one of: main, download, search, ai, tools, canvas, game, group, owner
    filename: __filename
},
async (conn, mek, m, { from, q, args, sender, pushname, isGroup, isAdmins, isOwner, isSudo, reply }) => {
    try {
        // implementation
    } catch (e) {
        reply("❌ Error: " + e.message);
    }
});
5. Always wrap async logic in try/catch and reply cleanly on errors.`;

function extractCode(raw) {
    let code = (raw || '').trim();
    const fence = code.match(/```(?:javascript|js)?\s*([\s\S]*?)```/i);
    if (fence) code = fence[1].trim();
    return code;
}

function validateJsSyntax(code, filename = 'plugin.js') {
    new vm.Script(code, { filename });
}

function suggestFilename(code, prompt) {
    const m = code.match(/pattern:\s*['"]([a-z0-9_-]+)['"]/i);
    if (m) return `${m[1].toLowerCase()}.js`;
    const slug = (prompt || 'custom').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 20);
    return `${slug || 'custom'}.js`;
}

function addToMenu(pattern, desc, category = 'tools') {
    if (!fs.existsSync(MENU_PATH)) return false;
    let menuSrc = fs.readFileSync(MENU_PATH, 'utf8');
    if (new RegExp(`cmd:\\s*['"]${pattern}['"]`).test(menuSrc)) return false;

    const validCats = ['main', 'download', 'search', 'ai', 'tools', 'canvas', 'game', 'group', 'owner'];
    const targetCat = validCats.includes(category) ? category : 'tools';
    const secRegex = new RegExp(`(key:\\s*'${targetCat}'[\\s\\S]*?commands:\\s*\\[)([\\s\\S]*?)(\\n\\s*\\])`);
    const match = menuSrc.match(secRegex);
    if (!match) return false;

    const cleanDesc = (desc || 'Custom command').replace(/'/g, "\\'").slice(0, 45);
    const entry = `,\n            { cmd: '${pattern}', args: '', desc: '${cleanDesc}' }`;
    menuSrc = menuSrc.replace(secRegex, `$1$2${entry}$3`);
    fs.writeFileSync(MENU_PATH, menuSrc, 'utf8');
    return true;
}

function removeFromMenu(pattern) {
    if (!fs.existsSync(MENU_PATH)) return false;
    let menuSrc = fs.readFileSync(MENU_PATH, 'utf8');
    const lineRegex = new RegExp(`,?\\s*\\{\\s*cmd:\\s*['"]${pattern}['"][^}]*\\}`, 'g');
    const updated = menuSrc.replace(lineRegex, '');
    if (updated !== menuSrc) {
        fs.writeFileSync(MENU_PATH, updated, 'utf8');
        return true;
    }
    return false;
}

function gitSync(message) {
    return new Promise((resolve) => {
        const root = path.join(__dirname, '..');
        const token = process.env.GITHUB_TOKEN;
        const pushCmd = token
            ? `git add -A && git commit -m "${message.replace(/"/g, "'")}" && git push https://${token}@github.com/Syam-2211/Xymbot.git main`
            : `git add -A && git commit -m "${message.replace(/"/g, "'")}" && git push origin main`;
        exec(pushCmd, { cwd: root, timeout: 25000 }, (err, stdout, stderr) => {
            if (err) return resolve({ ok: false, msg: stderr || err.message });
            resolve({ ok: true, msg: stdout.trim() });
        });
    });
}

// ─── 1. .agent <prompt> — Generate .js plugin via Gemini ──────────────────────
cmd({
    pattern: 'agent',
    alias: ['buildcmd', 'aicmd', 'makecmd'],
    react: '🤖',
    desc: 'Generate a new XYMBOT .js plugin using Gemini AI (Owner only)',
    category: 'owner',
    filename: __filename
},
async (conn, mek, m, { from, q, isOwner, reply }) => {
    if (!isOwner) return reply('👑 Owner only.');
    if (!q) return reply('🤖 *Usage:* `.agent <describe the command you want>`\n*Example:* `.agent create a .qr command that generates a QR code image from text`');

    const geminiKey = String(process.env.GEMINI_API_KEY || global.GEMINI_API_KEY || '').trim();
    if (!geminiKey || geminiKey.includes('your_gemini')) {
        return reply('❌ `GEMINI_API_KEY` is not configured.');
    }

    await reply('🤖 *Agent is coding your plugin...*');

    try {
        const models = ['gemini-3.8-flash', 'gemini-flash-latest'];
        const failures = [];
        let code;
        for (const model of models) {
            let data;
            try {
                const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
                ({ data } = await axios.post(endpoint, {
                    contents: [{ role: 'user', parts: [{ text: `${SYSTEM_PROMPT}\n\nUSER REQUEST: ${q}` }] }]
                }, { headers: { 'x-goog-api-key': geminiKey }, timeout: 60000 }));
            } catch (err) {
                const http = err.response?.status;
                const reason = {400: 'invalid request or key', 401: 'authentication failed',
                    403: 'access denied', 404: 'model unavailable', 429: 'rate limit or quota',
                    503: 'service unavailable'}[http];
                const network = ['ECONNABORTED','ETIMEDOUT'].includes(err.code) ? 'timeout' : 'network error';
                failures.push(`${model}: ${Number.isInteger(http) ? 'HTTP ' + http + ' ' + (reason || 'API error') : network}`);
                if (http === 404 || http === 503) continue;
                break;
            }
            const candidate = data?.candidates?.[0];
            if (data?.promptFeedback?.blockReason || (candidate?.finishReason && candidate.finishReason !== 'STOP')) {
                failures.push(model + (candidate?.finishReason === 'MAX_TOKENS' ? ': output truncated' : ': response blocked or incomplete'));
                break;
            }
            const parts = candidate?.content?.parts;
            const raw = Array.isArray(parts) ? parts.filter(p => !p?.thought && typeof p?.text === 'string').map(p => p.text).join('') : '';
            code = extractCode(raw);
            if (code) break;
            failures.push(model + ': empty response');
        }
        if (!code) {
            console.warn('[agent]', failures.join('; '));
            return reply('❌ Gemini: ' + failures.join('\n'));
        }
        validateJsSyntax(code);
        const fileName = suggestFilename(code, q);

        await conn.sendMessage(from, {
            document: Buffer.from(code, 'utf8'),
            mimetype: 'application/javascript',
            fileName,
            caption: `🤖 *Generated Plugin:* \`${fileName}\`\n\n✅ Syntax verified!\n👉 Reply to this file with *\`.ncmd\`* to install & activate it.`
        }, { quoted: mek });
    } catch (e) {
        reply(`❌ Agent Error: ${e.message}`);
    }
});

// ─── 2. .ncmd — Install & hot-load a .js plugin ──────────────────────────────
cmd({
    pattern: 'ncmd',
    alias: ['installcmd', 'addcmd'],
    react: '📥',
    desc: 'Install a .js plugin file (reply to .js document) and update menu/repo',
    category: 'owner',
    filename: __filename
},
async (conn, mek, m, { isOwner, reply }) => {
    if (!isOwner) return reply('👑 Owner only.');

    const quoted = mek.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const doc = quoted?.documentMessage || quoted?.documentWithCaptionMessage?.message?.documentMessage;
    if (!doc || !doc.fileName?.endsWith('.js')) {
        return reply('📥 Reply to a *`.js` plugin file* with `.ncmd` to install it.');
    }

    try {
        const { downloadContentFromMessage } = await import('@whiskeysockets/baileys');
        const stream = await downloadContentFromMessage(doc, 'document');
        const chunks = [];
        for await (const c of stream) chunks.push(c);
        const code = Buffer.concat(chunks).toString('utf8');

        const safeName = path.basename(doc.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
        validateJsSyntax(code, safeName);

        const targetPath = path.join(PLUGINS_DIR, safeName);
        fs.writeFileSync(targetPath, code, 'utf8');

        // Hot-reload in memory
        for (let i = commands.length - 1; i >= 0; i--) {
            if (commands[i].filename === targetPath) commands.splice(i, 1);
        }
        delete require.cache[require.resolve(targetPath)];
        require(targetPath);

        // Update menu.js if pattern found
        const patMatch = code.match(/pattern:\s*['"]([a-z0-9_-]+)['"]/i);
        const descMatch = code.match(/desc:\s*['"]([^'"]+)['"]/i);
        const catMatch = code.match(/category:\s*['"]([a-z0-9_-]+)['"]/i);
        const pattern = patMatch?.[1];
        const menuUpdated = pattern ? addToMenu(pattern, descMatch?.[1], catMatch?.[1]?.toLowerCase()) : false;

        const gitRes = await gitSync(`feat(agent): install plugin ${safeName}`);
        reply(
            `✅ *Plugin Installed & Activated!*\n\n` +
            `• *File:* \`plugins/${safeName}\`\n` +
            `• *Command:* ${pattern ? `\`.${pattern}\`` : 'Loaded'}\n` +
            `• *Menu Updated:* ${menuUpdated ? 'Yes ✅' : 'Skipped'}\n` +
            `• *GitHub Sync:* ${gitRes.ok ? 'Pushed ✅' : 'Local only (set GITHUB_TOKEN for auto-push)'}`
        );
    } catch (e) {
        reply(`❌ Install failed: ${e.message}`);
    }
});

// ─── 3. .dcmd <name> — Delete a plugin ───────────────────────────────────────
cmd({
    pattern: 'dcmd',
    alias: ['delcmd', 'removecmd'],
    react: '🗑️',
    desc: 'Delete a plugin file from plugins/ and remove from menu/repo',
    category: 'owner',
    filename: __filename
},
async (conn, mek, m, { args, isOwner, reply }) => {
    if (!isOwner) return reply('👑 Owner only.');
    const raw = (args[0] || '').trim().replace(/^\./, '');
    if (!raw) return reply('🗑️ *Usage:* `.dcmd <filename or command>`\n*Example:* `.dcmd qr.js` or `.dcmd qr`');

    const fileName = raw.endsWith('.js') ? raw : `${raw}.js`;
    const targetPath = path.join(PLUGINS_DIR, path.basename(fileName));

    if (!fs.existsSync(targetPath)) {
        return reply(`❌ Plugin \`plugins/${path.basename(fileName)}\` not found.`);
    }

    // Unload from memory
    for (let i = commands.length - 1; i >= 0; i--) {
        if (commands[i].filename === targetPath) commands.splice(i, 1);
    }
    try { delete require.cache[require.resolve(targetPath)]; } catch (_) {}
    fs.unlinkSync(targetPath);

    const pat = path.basename(fileName, '.js');
    const menuRemoved = removeFromMenu(pat);
    const gitRes = await gitSync(`chore(agent): remove plugin ${path.basename(fileName)}`);

    reply(
        `🗑️ *Plugin Deleted!*\n\n` +
        `• *File:* \`plugins/${path.basename(fileName)}\`\n` +
        `• *Menu Cleaned:* ${menuRemoved ? 'Yes ✅' : 'No entry found'}\n` +
        `• *GitHub Sync:* ${gitRes.ok ? 'Pushed ✅' : 'Local only'}`
    );
});

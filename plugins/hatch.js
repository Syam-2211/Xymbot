const { cmd, commands } = require('../command');
const fs = require('fs');
const path = require('path');
const pino = require('pino');

if (!global.__hatchedBots) global.__hatchedBots = new Map();

async function startSubBot(num, notifyConn, notifyJid, quotedMek) {
    const {
        default: makeWASocket,
        useMultiFileAuthState,
        fetchLatestBaileysVersion,
        makeCacheableSignalKeyStore,
        DisconnectReason
    } = await import('@whiskeysockets/baileys');
    const cleanNum = num.replace(/\D/g, '');
    const authDir = path.join(__dirname, `../session_hatch_${cleanNum}`);
    if (!fs.existsSync(authDir)) fs.mkdirSync(authDir, { recursive: true });

    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    const { version } = await fetchLatestBaileysVersion();

    const subConn = makeWASocket({
        version,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        browser: ['Ubuntu', 'Chrome', '20.0.04'],
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' }))
        },
        generateHighQualityLinkPreview: false
    });

    global.__hatchedBots.set(cleanNum, subConn);
    subConn.ev.on('creds.update', saveCreds);

    // Request 8-digit pairing code if not yet registered
    if (!subConn.authState.creds.registered) {
        setTimeout(async () => {
            try {
                const code = await subConn.requestPairingCode(cleanNum);
                const formatted = code?.match(/.{1,4}/g)?.join('-') || code;
                await notifyConn.sendMessage(notifyJid, {
                    text: `🐣 *HATCH SUB-BOT PAIRING CODE*\n\n📱 *Number:* +${cleanNum}\n🔑 *Code:* *${formatted}*\n\nOpen WhatsApp → *Linked Devices* → *Link with phone number* and enter this code within 60 seconds.`
                }, { quoted: quotedMek });
            } catch (e) {
                await notifyConn.sendMessage(notifyJid, {
                    text: `❌ Failed to generate pairing code for +${cleanNum}: ${e.message}`
                }, { quoted: quotedMek });
            }
        }, 2500);
    }

    subConn.ev.on('connection.update', async ({ connection, lastDisconnect }) => {
        if (connection === 'open') {
            await notifyConn.sendMessage(notifyJid, {
                text: `✅ *Sub-Bot (+${cleanNum}) is now ONLINE!*`
            });
        } else if (connection === 'close') {
            const code = lastDisconnect?.error?.output?.statusCode;
            if (code !== DisconnectReason.loggedOut) {
                startSubBot(cleanNum, notifyConn, notifyJid, null);
            } else {
                global.__hatchedBots.delete(cleanNum);
                try { fs.rmSync(authDir, { recursive: true, force: true }); } catch (_) { }
            }
        }
    });

    // Lightweight command bridge so the hatched sub-bot executes Xymbot commands
    subConn.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        const mek = messages[0];
        if (!mek?.message) return;

        const from = mek.key.remoteJid;
        const isGroup = from.endsWith('@g.us');
        const sender = mek.key.fromMe
            ? (subConn.user.id.split(':')[0] + '@s.whatsapp.net')
            : (isGroup ? mek.key.participant : from);
        const body =
            mek.message.conversation ||
            mek.message.extendedTextMessage?.text ||
            mek.message.imageMessage?.caption ||
            mek.message.videoMessage?.caption || '';

        const prefix = global.PREFIX || '.';
        if (!body.startsWith(prefix)) return;

        const parts = body.slice(prefix.length).trim().split(/\s+/);
        const cmdName = parts[0]?.toLowerCase();
        const args = parts.slice(1);
        const q = args.join(' ');
        const reply = (txt) => subConn.sendMessage(from, { text: txt }, { quoted: mek });

        const matched = commands.find(
            c => c.pattern === cmdName || (Array.isArray(c.alias) && c.alias.includes(cmdName))
        );
        if (!matched) return;

        try {
            await matched.function(subConn, mek, mek, {
                from,
                sender,
                pushname: mek.pushName || 'User',
                args,
                q,
                isGroup,
                isOwner: mek.key.fromMe,
                isSudo: false,
                reply
            });
        } catch (err) {
            console.error(`[Hatch ${cleanNum} Cmd Error]:`, err);
        }
    });
}

cmd({
    pattern: 'hatch',
    alias: ['clonebot', 'subbot'],
    react: '🐣',
    desc: 'Spawn a sub-bot session via 8-digit pairing code. Usage: .hatch 919876543210',
    category: 'owner',
    filename: __filename
},
    async (conn, mek, m, { from, args, isOwner, isSudo, reply }) => {
        if (!isOwner && !isSudo) return reply('👑 Owner / Sudo only.');
        const num = (args[0] || '').replace(/\D/g, '');
        if (num.length < 10) {
            return reply('🐣 *Usage:* `.hatch <countrycode+number>`\n*Example:* `.hatch 919876543210`');
        }
        if (global.__hatchedBots.has(num)) {
            return reply(`⚠️ Sub-bot for +${num} is already running. Use \`.delhatch ${num}\` first.`);
        }
        await reply(`⏳ Initializing sub-bot session for *+${num}*...`);
        await startSubBot(num, conn, from, mek);
    });

cmd({
    pattern: 'delhatch',
    alias: ['stophatch', 'listbots'],
    react: '🛑',
    desc: 'Stop a hatched sub-bot or list active sub-bots',
    category: 'owner',
    filename: __filename
},
    async (conn, mek, m, { args, isOwner, isSudo, reply }) => {
        if (!isOwner && !isSudo) return reply('👑 Owner / Sudo only.');
        const num = (args[0] || '').replace(/\D/g, '');
        if (!num) {
            const list = [...global.__hatchedBots.keys()];
            return reply(list.length
                ? `🐣 *Active Sub-Bots:*\n${list.map(n => `• +${n}`).join('\n')}`
                : '📭 No active hatched sub-bots.');
        }
        const sub = global.__hatchedBots.get(num);
        if (!sub) return reply(`❌ No active sub-bot found for +${num}.`);
        try { await sub.logout(); } catch (_) { }
        global.__hatchedBots.delete(num);
        const authDir = path.join(__dirname, `../session_hatch_${num}`);
        try { fs.rmSync(authDir, { recursive: true, force: true }); } catch (_) { }
        reply(`🛑 Sub-bot *+${num}* disconnected and session wiped.`);
    });
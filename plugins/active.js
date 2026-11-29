const { cmd } = require('../command');

if (!global.__groupActivity) global.__groupActivity = new Map();
if (!global.__onlinePresence) global.__onlinePresence = new Map();

function ensureActivityHooks(conn) {
    if (conn.__activityHooked) return;
    conn.__activityHooked = true;

    conn.ev.on('messages.upsert', ({ messages }) => {
        for (const mek of messages) {
            const jid = mek.key?.remoteJid;
            const sender = mek.key?.participant;
            if (!jid?.endsWith('@g.us') || !sender) continue;
            if (!global.__groupActivity.has(jid)) global.__groupActivity.set(jid, new Map());
            const gMap = global.__groupActivity.get(jid);
            const prev = gMap.get(sender) || { count: 0, lastSeen: 0 };
            gMap.set(sender, { count: prev.count + 1, lastSeen: Date.now() });
        }
    });

    conn.ev.on('presence.update', ({ id, presences }) => {
        if (!id?.endsWith('@g.us') || !presences) return;
        if (!global.__onlinePresence.has(id)) global.__onlinePresence.set(id, new Map());
        const pMap = global.__onlinePresence.get(id);
        for (const [userJid, info] of Object.entries(presences)) {
            if (['available', 'composing', 'recording'].includes(info?.lastKnownPresence)) {
                pMap.set(userJid, Date.now());
            }
        }
    });
}

function timeAgo(ms) {
    const sec = Math.floor((Date.now() - ms) / 1000);
    if (sec < 60) return `${sec}s ago`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    return `${hr}h ${min % 60}m ago`;
}

cmd({
    pattern: 'active',
    alias: ['listonline', 'online', 'leaderboard'],
    react: '🟢',
    desc: 'List currently online and most active members in the group',
    category: 'group',
    filename: __filename
},
    async (conn, mek, m, { from, isGroup, reply }) => {
        ensureActivityHooks(conn);
        if (!isGroup) return reply('⚠️ Groups only.');

        try {
            await conn.presenceSubscribe(from).catch(() => { });
            const meta = await conn.groupMetadata(from);
            const now = Date.now();
            const pMap = global.__onlinePresence.get(from) || new Map();
            const gMap = global.__groupActivity.get(from) || new Map();

            // Online within last 3 minutes
            const onlineUsers = meta.participants.filter(p => {
                const seen = pMap.get(p.id) || gMap.get(p.id)?.lastSeen || 0;
                return now - seen < 3 * 60 * 1000;
            });

            // Top active chatters since bot boot
            const topActive = [...gMap.entries()]
                .sort((a, b) => b[1].count - a[1].count)
                .slice(0, 10);

            const mentions = new Set();
            let text = `🟢 *ONLINE MEMBERS (${onlineUsers.length}/${meta.participants.length})*\n`;
            if (onlineUsers.length) {
                for (const u of onlineUsers.slice(0, 20)) {
                    mentions.add(u.id);
                    text += `• @${u.id.split('@')[0]}\n`;
                }
            } else {
                text += `_No live presence pings detected yet — keep chatting!_\n`;
            }

            if (topActive.length) {
                text += `\n🔥 *TOP ACTIVE IN SESSION*\n`;
                topActive.forEach(([jid, stat], i) => {
                    mentions.add(jid);
                    text += `${i + 1}. @${jid.split('@')[0]} — *${stat.count}* msgs (${timeAgo(stat.lastSeen)})\n`;
                });
            }

            await conn.sendMessage(from, { text, mentions: [...mentions] }, { quoted: mek });
        } catch (err) {
            console.error('[Active Error]:', err);
            reply('❌ Could not fetch group activity.');
        }
    });
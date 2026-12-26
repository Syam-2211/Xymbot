'use strict';

// One instance per process so reconnects keep the same alert window.
module.exports = function createOwnerAlerts({ owner = process.env.OWNER_NUMBER, now = Date.now } = {}) {
    const configured = String(owner || '').split(',')[0].trim().replace(/^\+/, '');
    const windowMs = 5 * 60_000;
    const hits = new Map();
    const cooldown = new Map();
    const pending = new Map();
    let conn, sending = false;
    const descriptions = {
        storage: ['Session save failed', 'Check disk space and session folder write permissions before restarting.'],
        command: ['One command failed 3 times in 5 minutes', 'Check the plugin and its API settings in Render logs.'],
        connection: ['WhatsApp disconnected 3 times in 5 minutes', 'Check network and Render logs for repeated disconnects.'],
        handler: ['Message processing failed 3 times in 5 minutes', 'Check recent handler errors in Render logs.']
    };
    function number(jid) {
        const value = String(jid || '').split('@')[0].split(':')[0];
        return /^[1-9]\d{6,14}$/.test(value) ? value : '';
    }
    function userLabel(jid) {
        const id = number(jid);
        if (!id) return 'System / unknown';
        return (String(jid).endsWith('@lid') ? 'WhatsApp ID ' : 'User ') + '***' + id.slice(-4);
    }
    async function flush() {
        if (sending || !conn || !pending.size) return;
        sending = true;
        try {
            while (conn && pending.size) {
                const socket = conn;
                const bot = number(socket.user?.id);
                const to = configured || bot;
                if (!bot || !/^[1-9]\d{6,14}$/.test(to)) {
                    console.warn('[Owner alerts] Check OWNER_NUMBER and paired account.');
                    break;
                }
                const [key, item] = pending.entries().next().value;
                const [problem, fix] = descriptions[item.kind];
                const text = [
                    '🚨 *Xymbot owner alert*',
                    'User (last event): ' + item.user,
                    'Bot: +' + bot,
                    'Warning: ' + (item.kind === 'storage' ? 'CRITICAL' : 'REPEATED FAILURE'),
                    'Problem: ' + problem + (item.name ? ' (' + item.name + ')' : ''),
                    'Solution: ' + fix,
                    'Time: ' + new Date(item.at).toISOString()
                ].join('\n');
                await socket.sendMessage(to + '@s.whatsapp.net', { text });
                pending.delete(key);
            }
        } catch {
            console.warn('[Owner alerts] Delivery failed. Will retry on reconnect or next alert.');
        } finally {
            sending = false;
        }
    }
    function report(kind, sender, command) {
        if (!Object.hasOwn(descriptions, kind)) return;
        const name = kind === 'command' && typeof command === 'string' && /^[a-z][a-z0-9_-]{0,30}$/i.test(command) ? command.toLowerCase() : '';
        const key = kind + ':' + name;
        const at = now();
        for (const [k, until] of cooldown) if (until <= at) cooldown.delete(k);
        if (cooldown.has(key)) return;
        if (kind !== 'storage') {
            if (!hits.has(key) && hits.size >= 256) hits.delete(hits.keys().next().value);
            const times = (hits.get(key) || []).filter(t => at - t < windowMs);
            times.push(at);
            hits.set(key, times);
            if (times.length < 3) return;
            hits.delete(key);
            if (cooldown.size >= 6 || pending.size >= 6) return;
        }
        cooldown.set(key, at + 15 * 60_000);
        pending.set(key, { kind, name, at, user: userLabel(sender) });
        return flush();
    }
    return {
        report,
        open(socket) { conn = socket; return flush(); },
        close(socket) {
            if (conn && conn !== socket) return;
            conn = undefined;
            return report('connection');
        }
    };
};

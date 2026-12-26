'use strict';
const {randomUUID} = require('node:crypto');

function createReporter({token = process.env.MONITOR_TOKEN, send = global.fetch, now = Date.now} = {}) {
    const enabled = Boolean(token && /^[!-~]{1,256}$/.test(token));
    const endpoint = 'https://xymbot-dashboard.onrender.com/api/heartbeat';
    let socket, online = false, bot = '', inFlight, warned = false;
    const events = [];
    // Only count matched commands. Never retain arguments, phone numbers or chat text.
    const counts = new Map();
    let total = 0;
    function countCommand(label) {
        if (!enabled) return;
        total++;
        const name = typeof label === 'string' && /^[a-z][a-z0-9_-]{0,29}$/i.test(label)
            ? label.toLowerCase() : 'other';
        if (counts.has(name) || counts.size < 256) counts.set(name, (counts.get(name) || 0) + 1);
    }
    let baseline = process.cpuUsage(), since = process.hrtime.bigint(), cpu = null;
    function metrics() {
        const t = process.hrtime.bigint();
        const elapsedUs = Number(t - since) / 1000;
        if (elapsedUs >= 1000000) {
            const next = process.cpuUsage();
            const used = next.user + next.system - baseline.user - baseline.system;
            cpu = Math.max(0, Math.round(used * 1000 / elapsedUs) / 10);
            since = t;
            baseline = next;
        }
        return {
            cpu, ram: Math.round(process.memoryUsage().rss / 1048576),
            uptime: Math.floor(process.uptime()), total,
            top: [...counts].sort((a,b)=>b[1]-a[1]).slice(0,8)
        };
    }
    const run = randomUUID();
    const digits = jid => {
        const n = String(jid || '').split('@')[0].split(':')[0];
        return /^\d{4,16}$/.test(n) ? n.slice(-4) : '';
    };
    async function flush() {
        if (!enabled) return;
        if (inFlight) return inFlight;
        const batch = events.slice(0,25);
        inFlight = (async () => {
            try {
                const res = await send(endpoint, {
                    method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
                    headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
                    body:JSON.stringify({run,online,bot,metrics:metrics(),events:batch})
                });
                if (!res.ok) throw Error();
                events.splice(0,batch.length);
                warned=false;
            } catch {
                if (!warned) console.warn('[Monitor] Delivery failed. Check dashboard and MONITOR_TOKEN.');
                warned=true;
            }
        })();
        try { await inFlight; } finally { inFlight=undefined; }
    }
    let timer;
    function report(kind, jid, name) {
        if (!enabled || events.length>=50) return;
        const command = typeof name==='string' && /^[a-z][a-z0-9_-]{0,29}$/i.test(name) ? name.toLowerCase() : '';
        events.push({id:randomUUID(),kind,at:now(),user:digits(jid),command});
        if (!timer) timer=setTimeout(()=>{timer=null;void flush()},1200).unref();
    }
    function watch(conn) {
        if (!enabled) return;
        socket=conn;
        online=false;
        conn.ev.on('connection.update', ({connection})=>{
            if (socket!==conn || !['open','close'].includes(connection)) return;
            online=connection==='open';
            bot=digits(conn.user?.id)||bot;
            report(online?'connected':'disconnected');
        });
    }
    async function fatal(kind) {
        if (!enabled) return;
        online=false;
        report(kind);
        await Promise.race([(async()=>{if(inFlight) await inFlight;await flush()})(),new Promise(r=>setTimeout(r,2500).unref())]);
    }
    function start() {
        if (!enabled) return console.info('[Monitor] Disabled. Set MONITOR_TOKEN to enable.');
        report('started');
        setInterval(flush,30000).unref();
    }
    return {watch,report,start,flush,fatal,countCommand};
}
module.exports = {createReporter};

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {randomUUID}=require('node:crypto');
const {createReporter}=require('./lib/heartbeat');
test('masked telemetry, retries, stale socket and disabled mode',async()=>{
 const conn=()=>({ev:new EventEmitter(),user:{id:'12345678901:2@s.whatsapp.net'}});
 const a=conn(),b=conn(),payloads=[];
 const send=async(url,opts)=>{payloads.push(JSON.parse(opts.body));return {ok:payloads.length>1}};
 const idle=createReporter({token:'',send});idle.watch(a);await idle.flush();assert.equal(payloads.length,0);
 const h=createReporter({token:randomUUID(),send});h.watch(a);h.watch(b);
 b.ev.emit('connection.update',{connection:'open'});a.ev.emit('connection.update',{connection:'close'});
 h.report('command','11111112222@s.whatsapp.net','private text');
 await h.flush();await h.flush();
 assert.deepEqual(payloads[0],payloads[1]);assert.equal(payloads[0].online,true);
 assert.equal(payloads[0].bot,'8901');assert.equal(payloads[0].events[1].user,'2222');
 assert(!/private text|12345678901|11111112222/.test(JSON.stringify(payloads)));
 await h.fatal('logout');assert.equal(payloads[2].online,false);
});

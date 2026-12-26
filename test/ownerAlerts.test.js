const test = require('node:test');
const assert = require('node:assert/strict');
const create = require('../lib/ownerAlerts');
function setup(owner = '12345678901') {
    let t = 0;
    const sent = [];
    const socket = { user: { id: '12345678902:3@s.whatsapp.net' },
        async sendMessage(to, msg) { sent.push([to, msg.text]); } };
    const alerts = create({ owner, now: () => t });
    alerts.open(socket);
    return { alerts, socket, sent, tick: n => t += n };
}
test('only repeated failures notify the first owner; mask the sender and suppress repeats', async () => {
    const { alerts, sent, tick } = setup('12345678901,12345678903');
    const fail = () => alerts.report('command','12345678904@s.whatsapp.net','ping');
    await fail(); tick(301000); await fail(); await fail();
    assert.equal(sent.length,0);
    await fail(); await fail(); await fail(); await fail();
    assert.equal(sent.length,1);
    assert.equal(sent[0][0],'12345678901@s.whatsapp.net');
    assert.match(sent[0][1],/\*\*\*8904/);
    assert.doesNotMatch(sent[0][1],/12345678904/);
    assert.match(sent[0][1],/ping/);
    tick(901000); await fail(); await fail(); await fail();
    assert.equal(sent.length,2);
});
test('immediate session warning to self when no owner configured', async () => {
    const { alerts, sent } = setup('');
    await alerts.report('storage');
    assert.equal(sent[0][0],'12345678902@s.whatsapp.net');
    assert.match(sent[0][1],/CRITICAL/);
});
test('three disconnects wait for recovery', async () => {
    const { alerts, socket, sent } = setup();
    for (let i=0;i<3;i++) { await alerts.open(socket); alerts.close(socket); }
    assert.equal(sent.length,0);
    await alerts.open(socket);
    assert.equal(sent.length,1);
});
test('failed delivery stays queued; unsafe command text is excluded',async () => {
    const { alerts,socket,sent } = setup();
    await alerts.open({...socket,sendMessage:async()=>{throw Error('offline')}});
    for(let i=0;i<3;i++) await alerts.report('command',null,'private content');
    await alerts.open(socket);
    assert.equal(sent.length,1);
    assert.doesNotMatch(sent[0][1],/private content/);
});

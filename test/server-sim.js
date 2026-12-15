// Integration test: real server + socket clients play a fast game to the end.
const assert = require('assert');
const { spawn } = require('child_process');
const path = require('path');
const { io } = require('socket.io-client');

const PORT = 3998, URL = `http://localhost:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, GAME_SPEED: '0.08' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(res => srv.stdout.on('data', d => { if (String(d).includes('open')) res(); }));
  try {
    const mk = name => {
      const s = io(URL, { transports: ['websocket'], forceNew: true });
      s.name = name; s.evs = []; s.rooms = [];
      s.on('ev', list => {
        s.evs.push(...list);
        for (const [t, d] of list) {
          // play like a person: roll on my turn, answer quizzes (host always right, guest always wrong)
          if (t === 'turn' && d.p === s.id && !s.lazy) setTimeout(() => s.emit('roll'), 30);
          if (t === 'quiz' && d.p === s.id) setTimeout(() => s.emit('answer', s.wise ? d.options.indexOf(require('../shared/engine').VICES[d.v].cure) : (d.options.indexOf(require('../shared/engine').VICES[d.v].cure) + 1) % 3), 30);
        }
      });
      s.on('room', r => s.rooms.push(r));
      return new Promise(res => s.on('connect', () => { s.myId = s.id; res(s); }));
    };
    const call = (s, ev, d) => new Promise(res => s.emit(ev, d, res));
    const host = await mk('Host'); host.wise = true;
    const guest = await mk('Guest');
    const lazy = await mk('Lazy'); lazy.lazy = true; // never rolls: the turn timer must roll for them
    const c = await call(host, 'create', { name: 'Host' });
    assert.ok(c.ok);
    assert.ok((await call(guest, 'join', { code: c.code, name: 'Guest' })).ok);
    assert.ok((await call(lazy, 'join', { code: c.code, name: 'Lazy' })).ok);
    host.emit('total', 4);
    await sleep(100);
    guest.emit('start'); // not host: ignored
    await sleep(100);
    assert.ok(!host.rooms[host.rooms.length - 1].inGame);
    host.emit('start');
    let late;
    setTimeout(async () => { late = await mk('Late'); await call(late, 'join', { code: c.code, name: 'Late' }); }, 1500);
    setTimeout(() => guest.disconnect(), 2500);
    for (let i = 0; i < 1800 && !host.evs.some(e => e[0] === 'end'); i++) await sleep(100);
    await sleep(400); // let the last messages reach every client
    const end = host.evs.find(e => e[0] === 'end');
    if (!end) console.log('last events:', JSON.stringify(host.evs.slice(-6)), 'count', host.evs.length);
    assert.ok(end, 'game reached the end');
    const start = host.evs.find(e => e[0] === 'start')[1];
    assert.strictEqual(start.players.length, 4, 'filled to 4 with a bot');
    assert.ok(host.evs.some(e => e[0] === 'left' && e[1].p === guest.myId), 'guest replaced by a bot');
    assert.ok(host.evs.some(e => e[0] === 'roll' && e[1].p === lazy.id && e[1].auto), 'turn timer rolled for the idle player');
    assert.ok(late.evs.some(e => e[0] === 'sync') && late.evs.some(e => e[0] === 'end'), 'late joiner watched');
    const hostAnswers = host.evs.filter(e => e[0] === 'answer' && e[1].p === host.id).map(e => e[1]);
    assert.ok(hostAnswers.every(a => a.correct), 'host answers judged correct');
    const r = end[1].ranking;
    console.log('winner:', r[0].name, '| ranking:', r.map(p => `${p.name}@${p.pos} L${p.ladders.length} wise${p.wise}/${p.wise + p.unwise}`).join('  '));
    for (const s of [host, lazy, late]) s.disconnect();
    console.log('server-sim: all checks passed');
  } finally { srv.kill(); }
}
main().catch(e => { console.error(e); process.exit(1); });

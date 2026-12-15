// Timer-free simulation of many games to check the Moksha Patam rules.
const assert = require('assert');
const E = require('../shared/engine');

function play(seed, humans, total) {
  const g = new E.Game({ seed, speed: 0.05 });
  for (let i = 0; i < humans; i++) g.addPlayer('h' + i, 'Human ' + i, false);
  g.fillBots(total);
  assert.strictEqual(new Set(g.players.map(p => p.color)).size, g.players.length, 'unique colours');
  g.start(0);
  const ev = [];
  let now = 0;
  for (; g.state !== 'ended' && now < 2e7; now += 7) {
    // humans: roll sometimes late (timeout path), answer quiz with a random pick
    const p = g.cur;
    if (p && !p.bot && g.phase === 'roll' && Math.random() < 0.3) g.roll(p.id, now);
    if (p && !p.bot && g.phase === 'quiz' && Math.random() < 0.05) g.answer(p.id, Math.floor(Math.random() * 3), now);
    g.roll('nobody', now); // ignored
    g.tick(now);
    ev.push(...g.drain());
  }
  assert.strictEqual(g.state, 'ended', 'game ends');
  const end = ev.find(e => e[0] === 'end')[1];
  const winner = g.get(end.winner);
  assert.strictEqual(winner.pos, 100, 'winner on 100');
  for (const p of g.players) assert.ok(p.pos >= 0 && p.pos <= 100);
  assert.strictEqual(ev.filter(e => e[0] === 'win').length, 1);

  // replay positions from events and compare
  const pos = Object.fromEntries(g.players.map(p => [p.id, 0]));
  const punya = Object.fromEntries(g.players.map(p => [p.id, 0]));
  let lastTurn = null, lastRoll = null;
  for (const [type, d] of ev) {
    if (type === 'turn') {
      if (lastTurn && !d.extra) {
        const i = g.players.findIndex(p => p.id === lastTurn);
        assert.strictEqual(d.p, g.players[(i + 1) % g.players.length].id, 'turn order');
      }
      if (d.extra === 'six') assert.strictEqual(lastRoll.v, 6, "'six' extra turn only after a 6");
      if (d.extra) assert.strictEqual(d.p, lastTurn, 'extra turn goes to the same player');
      if (d.extra === 'punya') { assert.ok(punya[d.p] > 0, 'bonus roll only with a punya'); punya[d.p]--; }
      lastTurn = d.p;
    }
    if (type === 'roll') {
      assert.strictEqual(d.p, lastTurn); assert.strictEqual(d.from, pos[d.p]);
      assert.strictEqual(d.path.length, d.v); assert.ok(d.v >= 1 && d.v <= 6);
      pos[d.p] = d.to; lastRoll = d;
    }
    if (type === 'ladder') { assert.strictEqual(pos[d.p], d.from); assert.ok(d.to > d.from); pos[d.p] = d.to; }
    if (type === 'quiz') { assert.strictEqual(pos[d.p], d.cell); assert.strictEqual(d.options.length, 3); assert.ok(d.options.includes(E.VICES[d.v].cure)); }
    if (type === 'answer') {
      assert.strictEqual(pos[d.p], d.from);
      assert.strictEqual(d.to, d.tail, 'a snake always takes you to its tail');
      if (d.correct) punya[d.p] = Math.min(E.MAX_PUNYA, punya[d.p] + 1);
      assert.strictEqual(d.punya, punya[d.p], 'punya after answer');
      pos[d.p] = d.to;
    }
    if (type === 'satsang') for (const [id, n] of d.punya) punya[id] = n;
    assert.notStrictEqual(type, 'shield');
  }
  for (const p of g.players) assert.strictEqual(pos[p.id], p.pos, 'replayed position matches');
  const stats = {
    turns: ev.filter(e => e[0] === 'turn').length,
    ladders: ev.filter(e => e[0] === 'ladder').length,
    quizzes: ev.filter(e => e[0] === 'quiz').length,
    bonus: ev.filter(e => e[0] === 'turn' && e[1].extra === 'punya').length,
    satsang: ev.filter(e => e[0] === 'satsang').length,
    minutes: now / 0.05 / 60000
  };
  return stats;
}

// board sanity: no square is both a start and an end of two different jumps
const ends = [...E.LADDERS, ...E.SNAKES].flatMap(j => [j.from, j.to]);
assert.strictEqual(new Set(ends).size, ends.length, 'no shared ladder/snake squares');
assert.ok(E.LADDERS.every(l => l.to > l.from) && E.SNAKES.every(s => s.to < s.from));
assert.deepStrictEqual(E.cellRC(1), { row: 0, col: 0 });
assert.deepStrictEqual(E.cellRC(11), { row: 1, col: 9 });
assert.deepStrictEqual(E.cellRC(100), { row: 9, col: 0 });

const all = [];
for (let s = 1; s <= 40; s++) all.push(play(s, s % 3, 2 + (s % 3)));
const avg = k => (all.reduce((a, b) => a + b[k], 0) / all.length).toFixed(1);
console.log(`40 games: avg turns ${avg('turns')}, ladders ${avg('ladders')}, quizzes ${avg('quizzes')}, punya bonus rolls ${avg('bonus')}, satsang ${avg('satsang')}, ~${avg('minutes')} min real time`);
console.log('engine-sim: all checks passed');

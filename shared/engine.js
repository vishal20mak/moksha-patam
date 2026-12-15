/*
 * Moksha Patam: shared game engine (runs on the Node server and in the browser for solo practice).
 * Turn-based. Ladders are virtues, snakes are vices. Landing on a vice asks for its antidote virtue.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MokshaEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VIRTUES = {
    shraddha: { name: 'Shraddha', dev: 'श्रद्धा', en: 'Faith', about: 'Trust that keeps you walking the path, even in the dark.' },
    daya: { name: 'Daya', dev: 'दया', en: 'Compassion', about: 'Feeling the pain of others as your own.' },
    seva: { name: 'Seva', dev: 'सेवा', en: 'Selfless service', about: 'Action offered without wanting anything back.' },
    bhakti: { name: 'Bhakti', dev: 'भक्ति', en: 'Devotion', about: 'Love so complete that the small self is forgotten.' },
    satya: { name: 'Satya', dev: 'सत्य', en: 'Truth', about: 'Being true in thought, word and deed.' },
    ahimsa: { name: 'Ahimsa', dev: 'अहिंसा', en: 'Non-violence', about: 'Causing no harm to any being.' },
    dhyana: { name: 'Dhyana', dev: 'ध्यान', en: 'Meditation', about: 'A mind that rests, still and aware.' },
    gyana: { name: 'Gyana', dev: 'ज्ञान', en: 'Wisdom', about: 'Seeing things as they really are.' },
    vairagya: { name: 'Vairagya', dev: 'वैराग्य', en: 'Dispassion', about: 'Freedom from clinging to likes and dislikes.' }
  };

  // Antidotes: the virtue that overcomes each vice.
  const CURES = {
    santosha: { name: 'Santosha', dev: 'संतोष', en: 'Contentment' },
    tapas: { name: 'Tapas', dev: 'तपस्', en: 'Disciplined effort' },
    kshama: { name: 'Kshama', dev: 'क्षमा', en: 'Forgiveness' },
    mudita: { name: 'Mudita', dev: 'मुदिता', en: "Joy in others' joy" },
    viveka: { name: 'Viveka', dev: 'विवेक', en: 'Discernment' },
    vinaya: { name: 'Vinaya', dev: 'विनय', en: 'Humility' },
    sanyama: { name: 'Sanyama', dev: 'संयम', en: 'Restraint' },
    samarpana: { name: 'Samarpana', dev: 'समर्पण', en: 'Surrender' }
  };

  const VICES = {
    lobha: { name: 'Lobha', dev: 'लोभ', en: 'Greed', cure: 'santosha', color: '#c9961a', about: 'Wanting more, and more, and never feeling full.' },
    alasya: { name: 'Alasya', dev: 'आलस्य', en: 'Laziness', cure: 'tapas', color: '#8a5a3c', about: 'Putting off what matters until it is too late.' },
    krodha: { name: 'Krodha', dev: 'क्रोध', en: 'Anger', cure: 'kshama', color: '#c0392b', about: 'A fire that burns the one who holds it first.' },
    matsarya: { name: 'Matsarya', dev: 'मात्सर्य', en: 'Jealousy', cure: 'mudita', color: '#2e8b57', about: 'Pain at the happiness of others.' },
    moha: { name: 'Moha', dev: 'मोह', en: 'Delusion', cure: 'viveka', color: '#6c7a89', about: 'Attachment that clouds the mind and hides what is real.' },
    mada: { name: 'Mada', dev: 'मद', en: 'Pride', cure: 'vinaya', color: '#7d3c98', about: 'Intoxication with oneself.' },
    kama: { name: 'Kama', dev: 'काम', en: 'Craving', cure: 'sanyama', color: '#d63384', about: 'Endless hunger of the senses.' },
    ahankara: { name: 'Ahankara', dev: 'अहंकार', en: 'Ego', cure: 'samarpana', color: '#243447', about: 'The "I" that wants to be the centre of everything.' }
  };

  const LADDERS = [
    { from: 4, to: 25, v: 'shraddha' }, { from: 9, to: 31, v: 'daya' }, { from: 21, to: 42, v: 'seva' },
    { from: 28, to: 84, v: 'bhakti' }, { from: 36, to: 57, v: 'satya' }, { from: 51, to: 67, v: 'ahimsa' },
    { from: 62, to: 81, v: 'dhyana' }, { from: 71, to: 92, v: 'gyana' }, { from: 78, to: 98, v: 'vairagya' }
  ];
  const SNAKES = [
    { from: 17, to: 7, v: 'lobha' }, { from: 47, to: 26, v: 'alasya' }, { from: 54, to: 34, v: 'krodha' },
    { from: 64, to: 44, v: 'matsarya' }, { from: 87, to: 24, v: 'moha' }, { from: 93, to: 73, v: 'mada' },
    { from: 95, to: 75, v: 'kama' }, { from: 99, to: 41, v: 'ahankara' }
  ];

  // Animation lengths (ms). The server waits this long so every screen finishes the animation first.
  const ANIM = { dice: 800, hop: 200, ladder: 1200, snake: 1500, shield: 1100, satsang: 1000, result: 1700, pause: 380, win: 3200, start: 900 };
  const TIMERS = { roll: 15000, quiz: 12000 };
  const COLORS = [
    { id: 'saffron', hex: '#ff8f1f', name: 'Saffron' },
    { id: 'emerald', hex: '#12b886', name: 'Emerald' },
    { id: 'sapphire', hex: '#3b6cff', name: 'Sapphire' },
    { id: 'ruby', hex: '#e8368f', name: 'Ruby' }
  ];
  const BOT_NAMES = ['Gargi', 'Nachiketa', 'Maitreyi', 'Dhruva'];
  const MAX_PLAYERS = 4, MAX_PUNYA = 2, MAX_EXTRA = 2, BOT_WISDOM = 0.7;

  const ladderAt = n => LADDERS.find(l => l.from === n) || null;
  const snakeAt = n => SNAKES.find(s => s.from === n) || null;

  // Board geometry helper shared with the client: cell 1 bottom-left, rows snake upward, 100 top-left.
  function cellRC(n) {
    const r = Math.floor((n - 1) / 10);
    const i = (n - 1) % 10;
    return { row: r, col: r % 2 === 0 ? i : 9 - i };
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class Game {
    constructor(opts) {
      opts = opts || {};
      this.speed = opts.speed || 1; // < 1 only in tests
      this.rng = mulberry32(opts.seed == null ? (Math.random() * 4294967296) >>> 0 : opts.seed);
      this.players = [];
      this.out = [];
      this.state = 'lobby';
      this.wait = null;
      this.phase = 'none';
      this.turnNo = 0;
    }
    emit(type, data) { this.out.push([type, data]); }
    drain() { const o = this.out; this.out = []; return o; }
    ms(x) { return Math.round(x * this.speed); }

    addPlayer(id, name, bot) {
      if (this.players.length >= MAX_PLAYERS || this.state !== 'lobby') return null;
      const used = new Set(this.players.map(p => p.color));
      const color = COLORS.find(c => !used.has(c.id)).id;
      const p = { id, name: String(name || 'Player').slice(0, 20), bot: !!bot, color, pos: 0, punya: 0, ladders: [], vices: [], wise: 0, unwise: 0, bonus: 0, sixes: 0, rolls: 0 };
      this.players.push(p);
      return p;
    }
    fillBots(total) {
      const want = Math.max(2, Math.min(MAX_PLAYERS, total | 0));
      let k = 0;
      while (this.players.length < want) {
        const name = BOT_NAMES[k % BOT_NAMES.length]; k++;
        if (this.players.some(p => p.name === name)) continue;
        this.addPlayer('bot-' + k, name, true);
      }
    }
    get(id) { return this.players.find(p => p.id === id) || null; }
    get cur() { return this.players[this.turnIdx]; }

    convertToBot(id) {
      const p = this.get(id);
      if (!p || p.bot) return;
      p.bot = true; p.left = true;
      if (this.cur === p) this.botAt = 0; // act at once
      this.emit('left', { p: id });
    }

    start(now) {
      this.state = 'playing';
      this.turnIdx = 0;
      this.startedAt = now;
      this.emit('start', this.publicState());
      this.wait = { at: now + this.ms(ANIM.start), fn: t => this.startTurn(t, false) };
    }

    publicState() {
      return {
        players: this.players.map(p => ({ id: p.id, name: p.name, bot: p.bot, color: p.color, pos: p.pos, punya: p.punya, ladders: p.ladders.slice(), vices: p.vices.slice(), wise: p.wise, unwise: p.unwise })),
        state: this.state, phase: this.phase, turn: this.cur ? this.cur.id : null, deadline: this.deadline || 0,
        quiz: this.phase === 'quiz' && this.quiz ? this.quizInfo() : null,
        speed: this.speed
      };
    }

    // extra: false, 'six' (rolled a 6) or 'punya' (spent a punya for a bonus roll)
    startTurn(now, extra) {
      this.phase = 'roll';
      this.deadline = now + this.ms(TIMERS.roll);
      this.botAt = now + this.ms(700 + this.rng() * 600);
      this.turnNo++;
      this.emit('turn', { p: this.cur.id, n: this.turnNo, deadline: this.deadline, extra: extra || false, punya: this.cur.punya });
    }

    roll(id, now) {
      if (this.state !== 'playing' || this.phase !== 'roll' || !this.cur || this.cur.id !== id) return false;
      this.doRoll(this.cur, now, false);
      return true;
    }

    doRoll(p, now, auto) {
      const v = 1 + Math.floor(this.rng() * 6);
      const from = p.pos, path = [];
      let bounce = false;
      for (let k = 1; k <= v; k++) {
        let c = from + k;
        if (c > 100) { c = 200 - c; bounce = true; }
        path.push(c);
      }
      const to = path[path.length - 1];
      p.pos = to; p.rolls++;
      this.phase = 'anim';
      this.lastRoll = v;
      this.emit('roll', { p: p.id, v, from, to, path, bounce, auto: !!auto });
      let t = now + this.ms(ANIM.dice + path.length * ANIM.hop);

      if (to === 100) return this.win(p, t);
      const L = ladderAt(to), S = snakeAt(to);
      if (L) {
        p.pos = L.to; p.ladders.push(L.v);
        this.emit('ladder', { p: p.id, from: L.from, to: L.to, v: L.v });
        t += this.ms(ANIM.ladder);
      } else if (S) {
        // A snake always takes you to its tail. Naming its antidote earns a punya (a bonus roll).
        p.vices.push(S.v);
        const options = [VICES[S.v].cure];
        const others = Object.keys(CURES).filter(c => c !== VICES[S.v].cure);
        while (options.length < 3) {
          const c = others.splice(Math.floor(this.rng() * others.length), 1)[0];
          options.push(c);
        }
        for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [options[i], options[j]] = [options[j], options[i]]; }
        this.phase = 'quiz';
        this.quiz = { p: p.id, snake: S, options, correct: options.indexOf(VICES[S.v].cure), shownAt: t, deadline: t + this.ms(TIMERS.quiz) };
        this.deadline = this.quiz.deadline;
        this.botAt = t + this.ms(1500 + this.rng() * 1800);
        this.emit('quiz', this.quizInfo());
        return;
      }
      this.afterMove(p, t, v);
    }

    quizInfo() {
      const q = this.quiz;
      return { p: q.p, cell: q.snake.from, v: q.snake.v, options: q.options, deadline: q.deadline, shownAt: q.shownAt };
    }

    answer(id, choice, now) {
      if (this.state !== 'playing' || this.phase !== 'quiz' || !this.quiz || this.quiz.p !== id) return false;
      const p = this.get(id), q = this.quiz, S = q.snake;
      const correct = choice === q.correct;
      const to = S.to;
      if (correct) { p.wise++; p.punya = Math.min(MAX_PUNYA, p.punya + 1); } else p.unwise++;
      p.pos = to;
      this.quiz = null;
      this.phase = 'anim';
      this.emit('answer', { p: id, choice, correct, correctIndex: q.correct, cure: VICES[S.v].cure, v: S.v, from: S.from, tail: S.to, to, punya: p.punya, timeout: choice < 0 });
      this.afterMove(p, now + this.ms(ANIM.result + ANIM.snake), this.lastRoll);
      return true;
    }

    afterMove(p, t, v) {
      // Satsang: meeting fellow seekers on the same square gives everyone there a punya lotus.
      if (p.pos > 0 && p.pos < 100) {
        const met = this.players.filter(o => o !== p && o.pos === p.pos);
        if (met.length) {
          for (const o of [p, ...met]) o.punya = Math.min(MAX_PUNYA, o.punya + 1);
          this.emit('satsang', { p: p.id, with: met.map(o => o.id), cell: p.pos, punya: [p, ...met].map(o => [o.id, o.punya]) });
          t += this.ms(ANIM.satsang);
        }
      }
      let extra = false;
      if (v === 6 && p.sixes < MAX_EXTRA) { p.sixes++; extra = 'six'; }
      else {
        p.sixes = 0;
        if (p.punya > 0) { p.punya--; p.bonus++; extra = 'punya'; } // a punya is spent on a bonus roll
      }
      if (!extra) this.turnIdx = (this.turnIdx + 1) % this.players.length;
      this.wait = { at: t + this.ms(ANIM.pause), fn: now => this.startTurn(now, extra) };
    }

    win(p, t) {
      this.phase = 'won';
      this.winner = p.id;
      this.emit('win', { p: p.id });
      this.wait = { at: t + this.ms(ANIM.win), fn: () => this.finish() };
    }

    finish() {
      this.state = 'ended';
      this.phase = 'ended';
      const ranking = this.players.slice().sort((a, b) => (b.id === this.winner) - (a.id === this.winner) || b.pos - a.pos)
        .map(p => ({ id: p.id, name: p.name, bot: p.bot, color: p.color, pos: p.pos, ladders: p.ladders, vices: p.vices, wise: p.wise, unwise: p.unwise, bonus: p.bonus, rolls: p.rolls }));
      this.emit('end', { winner: this.winner, ranking });
    }

    tick(now) {
      if (this.state !== 'playing') return;
      if (this.wait && now >= this.wait.at) { const w = this.wait; this.wait = null; w.fn(now); }
      const p = this.cur;
      if (!p) return;
      if (this.phase === 'roll') {
        if (p.bot && now >= this.botAt) this.doRoll(p, now, false);
        else if (now >= this.deadline) this.doRoll(p, now, true);
      } else if (this.phase === 'quiz' && this.quiz) {
        if (p.bot && now >= this.botAt) {
          const q = this.quiz;
          const pick = this.rng() < BOT_WISDOM ? q.correct : (q.correct + 1 + Math.floor(this.rng() * 2)) % 3;
          this.answer(p.id, pick, now);
        } else if (now >= this.quiz.deadline) this.answer(p.id, -1, now);
      }
    }
  }

  return { VIRTUES, VICES, CURES, LADDERS, SNAKES, ANIM, TIMERS, COLORS, MAX_PLAYERS, MAX_PUNYA, cellRC, ladderAt, snakeAt, Game };
});

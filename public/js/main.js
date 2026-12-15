// Moksha Patam: client glue (networking, clock sync, rooms, animation queue, panel, quiz, end screen).
(() => {
  'use strict';
  const E = window.MokshaEngine, ANIM = E.ANIM;
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } return null; };
  const COLOR = Object.fromEntries(E.COLORS.map(c => [c.id, c.hex]));
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // ?debug=1&speed=0.3 exposes internals and speeds up solo games (used by the automated tests).
  const DEBUG = (() => { try { const q = new URLSearchParams(location.search); return { on: q.get('debug') === '1', speed: Number(q.get('speed')) || 1, seed: q.get('seed') == null ? null : Number(q.get('seed')) }; } catch (e) { return { on: false, speed: 1, seed: null }; } })();
  const S = { offset: 0, serverOffset: 0, synced: false, mode: null, myId: null, socketId: null, net: null, local: null, room: null, G: null, view: 'home' };
  const now = () => performance.now() + S.offset;

  // ------------------------------------------------------------------ UI helpers
  function show(id) { for (const el of document.querySelectorAll('.screen')) el.classList.toggle('hidden', el.id !== id); }
  function hideScreens() { for (const el of document.querySelectorAll('.screen')) el.classList.add('hidden'); }
  function msg(text, where) { $(where || '#home-msg').textContent = text || ''; }
  function toast(html, ms) {
    const el = $('#toast');
    el.innerHTML = html;
    el.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove('show'), ms || 2600);
  }
  function setUrlRoom(code) {
    try { const u = new URL(location.href); if (code) u.searchParams.set('room', code); else u.searchParams.delete('room'); history.replaceState(null, '', u); } catch (e) { /* sandboxed */ }
  }
  const dot = (color, size) => `<span class="seat" style="background:radial-gradient(circle at 35% 30%, #fff8, ${COLOR[color] || color} 45%, #0006);${size ? `width:${size}px;height:${size}px` : ''}"></span>`;

  // ------------------------------------------------------------------ networking
  function makeOnline() {
    if (typeof window.io !== 'function') return null;
    const socket = window.io({ transports: ['websocket', 'polling'] });
    socket.on('connect', () => { S.socketId = socket.id; msg(''); syncClock(); });
    socket.on('connect_error', () => { if (S.view === 'home') msg('Cannot reach the game server right now. Solo play still works.'); });
    socket.on('room', r => onRoom(r));
    socket.on('ev', list => onEvents(list, 'online'));
    socket.on('toLobby', () => { if (S.room && S.mode === 'online') enterRoom(); });
    socket.on('disconnect', () => { if (S.mode === 'online' && S.room) { S.room = null; goHome(); msg('Connection lost. Join the room again with its code.'); } });
    return {
      socket,
      call: (ev, d) => new Promise(res => { const to = setTimeout(() => res({ error: 'The server did not answer. Please try again.' }), 6000); socket.emit(ev, d, r => { clearTimeout(to); res(r || {}); }); }),
      emit: (ev, d) => socket.emit(ev, d)
    };
  }
  async function syncClock() {
    const sock = S.net && S.net.socket;
    if (!sock || !sock.connected) return;
    const samples = [];
    for (let i = 0; i < 5; i++) {
      const c = performance.now();
      const r = await new Promise(res => { const to = setTimeout(() => res(null), 1500); sock.emit('sync', c, x => { clearTimeout(to); res(x); }); });
      if (r) { const c2 = performance.now(), rtt = c2 - c; samples.push({ rtt, off: r.s + rtt / 2 - c2 }); }
      await sleep(60);
    }
    if (!samples.length) return;
    samples.sort((a, b) => a.rtt - b.rtt);
    S.serverOffset = samples[0].off;
    S.synced = true;
    if (S.mode === 'online') S.offset = S.serverOffset;
  }
  function makeLocal() {
    let game = null, timer = null;
    const pump = () => { if (!game) return; const out = game.drain(); if (out.length) onEvents(out, 'local'); };
    return {
      start(name, total) {
        this.stop();
        game = new E.Game({ speed: DEBUG.speed, seed: DEBUG.on ? DEBUG.seed : null });
        game.addPlayer('me', name, false);
        game.fillBots(total);
        game.start(performance.now());
        pump();
        timer = setInterval(() => { if (!game) return; game.tick(performance.now()); pump(); if (game && game.state === 'ended') { clearInterval(timer); timer = null; } }, 30);
      },
      roll() { if (game) { game.roll('me', performance.now()); pump(); } },
      answer(i) { if (game) { game.answer('me', i, performance.now()); pump(); } },
      stop() { if (timer) clearInterval(timer); timer = null; game = null; }
    };
  }
  const act = {
    roll: () => (S.mode === 'local' ? S.local.roll() : S.net.emit('roll')),
    answer: i => (S.mode === 'local' ? S.local.answer(i) : S.net.emit('answer', i))
  };

  // ------------------------------------------------------------------ home & room
  function playerName(required) {
    const n = $('#in-name').value.trim();
    if (!n && required) { msg('Please enter your name first.'); $('#in-name').focus(); return null; }
    if (n) store('mp-name', n);
    return n || 'Sadhaka';
  }
  // The painted board rests behind the home and room screens.
  function showPreview() {
    $('#app').classList.remove('hidden');
    $('#app').classList.add('preview');
    hideQuiz();
    Board.setPlayers([]);
    Board.setActive(null);
    fit();
  }
  function goHome() {
    S.view = 'home'; S.G = null; Q.length = 0;
    if (S.local) S.local.stop();
    showPreview();
    show('screen-home');
  }
  function leaveRoom() { if (S.net && S.room) S.net.emit('leaveRoom'); S.room = null; setUrlRoom(null); }
  function enterRoom() {
    S.view = 'room'; S.G = null; S.mode = 'online'; Q.length = 0;
    showPreview();
    show('screen-room');
    renderRoom();
  }
  function onRoom(r) { S.room = r; if (S.view === 'room') renderRoom(); if (S.view === 'end') renderEndActions(); }
  function renderRoom() {
    const r = S.room;
    if (!r) return;
    $('#room-code').textContent = r.code;
    const isHost = r.host === S.socketId;
    const seats = [];
    r.players.forEach((p, i) => seats.push(`<li class="${p.id === S.socketId ? 'me' : ''}">${dot(E.COLORS[i].id)}<span>${esc(p.name)}</span><span class="tagx">${p.id === r.host ? 'host' : ''}${p.id === S.socketId ? (p.id === r.host ? ' · you' : 'you') : ''}</span></li>`));
    for (let i = r.players.length; i < E.MAX_PLAYERS; i++) seats.push(`<li class="empty">${dot(E.COLORS[i].id)}<span>${i < r.total ? 'A bot will take this seat' : 'Empty seat'}</span></li>`);
    $('#room-list').innerHTML = seats.join('');
    document.querySelector('.host-only').classList.toggle('hidden', !isHost);
    document.querySelector('.guest-only').classList.toggle('hidden', isHost);
    $('#sel-total').value = String(r.total);
    $('#btn-start').disabled = r.inGame;
    msg(r.inGame ? 'A game is in progress. You will see it in a moment…' : '', '#room-msg');
  }
  function startSolo() {
    if (S.room) leaveRoom();
    S.local = S.local || makeLocal();
    S.local.start(playerName(false), Number($('#sel-solo').value) || 4);
  }

  // ------------------------------------------------------------------ event queue (animations play one after another)
  const Q = [];
  let running = false;
  function onEvents(list, src) {
    for (const ev of list) {
      if (ev[0] === 'start' || ev[0] === 'sync') { Q.length = 0; S.src = src; }
      if (src !== S.src) continue;
      Q.push(ev);
    }
    if (!running) runQueue();
  }
  async function runQueue() {
    running = true;
    while (Q.length) {
      const [type, d] = Q.shift();
      const fast = Q.length > 6; // fell behind (hidden tab): skip animations
      try { await handle(type, d, fast); } catch (e) { console.error(e); }
    }
    running = false;
    updateRollButton();
  }
  async function handle(type, d, fast) {
    if (type === 'start' || type === 'sync') return setupGame(d, type === 'sync');
    const G = S.G;
    if (!G) return;
    const sp = G.speed || 1;
    const P = id => G.players.get(id);
    switch (type) {
      case 'turn': {
        G.turn = d.p; G.phase = 'roll'; G.deadline = d.deadline; G.timerLen = E.TIMERS.roll * sp;
        if (d.punya != null) P(d.p).punya = d.punya;
        if (d.extra === 'punya') log(P(d.p), 'spends a punya ✿ for a bonus roll');
        Board.setActive(d.p);
        renderPanel();
        const mine = d.p === S.myId;
        $('#turn').classList.toggle('mine', mine);
        $('#turn-dot').style.background = `radial-gradient(circle at 35% 30%, #fff8, ${COLOR[P(d.p).color]} 45%, #0006)`;
        $('#turn-name').textContent = mine ? 'Your turn' : `${P(d.p).name}'s turn`;
        $('#turn-sub').textContent = d.extra === 'six' ? 'Rolled a 6: roll again!' : d.extra === 'punya' ? 'Punya ✿ gives a bonus roll!' : mine ? 'Roll the dice' : (P(d.p).bot ? 'Thinking…' : 'Waiting for the roll…');
        if (d.extra === 'punya') toast(`✿ ${mine ? 'Your' : esc(P(d.p).name) + "'s"} punya gives a bonus roll`, 1800);
        if (mine) Sound.turn();
        break;
      }
      case 'roll': {
        G.phase = 'anim';
        updateRollButton();
        const p = P(d.p);
        $('#turn-sub').textContent = `Rolled ${d.v}${d.auto ? ' (time ran out)' : ''}`;
        if (!fast) { Sound.dice(); await Dice.roll(d.v, ANIM.dice * sp); await Board.hop(d.p, d.from, d.path, ANIM.hop * sp); }
        else { Dice.set(d.v); Board.place(d.p, d.to); }
        p.pos = d.to;
        log(p, `rolled <b>${d.v}</b> → ${d.to}${d.bounce ? ' (bounced back)' : ''}${d.auto ? ' · auto' : ''}`);
        renderPanel();
        break;
      }
      case 'ladder': {
        const p = P(d.p), V = E.VIRTUES[d.v];
        toast(`<span class="c-v">${esc(V.name)} · ${V.dev}</span> lifts ${esc(p.name)}: ${d.from} → ${d.to}<br><small>${esc(V.en)}: ${esc(V.about)}</small>`, ANIM.ladder * sp + 1200);
        if (!fast) { Sound.ladder(); await Board.climb(d.p, d.from, d.to, ANIM.ladder * sp); } else Board.place(d.p, d.to);
        p.pos = d.to; p.ladders.push(d.v);
        log(p, `climbed <span class="c-v">${V.name}</span> ${d.from} → ${d.to}`);
        renderPanel();
        break;
      }
      case 'shield': {
        const p = P(d.p), V = E.VICES[d.v];
        p.punya = d.punya; p.vices.push(d.v);
        toast(`✿ Punya protects ${esc(p.name)} from <span class="c-x">${V.name}</span>`, ANIM.shield * sp + 900);
        if (!fast) { Sound.shield(); await Board.shield(d.p, ANIM.shield * sp); }
        log(p, `was protected from <span class="c-x">${V.name}</span> by punya ✿`);
        renderPanel();
        break;
      }
      case 'quiz': {
        G.phase = 'quiz'; G.quiz = d; G.deadline = d.deadline; G.timerLen = d.deadline - d.shownAt;
        P(d.p).vices.push(d.v);
        showQuiz(d);
        break;
      }
      case 'answer': {
        const p = P(d.p), V = E.VICES[d.v], C0 = E.CURES[d.cure];
        revealQuiz(d);
        if (d.correct) { p.wise++; Sound.chime(); } else { p.unwise++; Sound.wrong(); }
        if (d.punya != null) p.punya = d.punya;
        if (!fast) await sleep(ANIM.result * sp);
        hideQuiz();
        if (!fast) { Sound.snake(); await Board.slide(d.p, d.from, d.to, ANIM.snake * sp); } else Board.place(d.p, d.to);
        p.pos = d.to;
        log(p, d.correct ? `slid down <span class="c-x">${V.name}</span> → ${d.to}, but named <span class="c-v">${C0.name}</span>: +1 punya ✿` : `slid down <span class="c-x">${V.name}</span> → ${d.to}`);
        renderPanel();
        break;
      }
      case 'satsang': {
        const p = P(d.p);
        for (const [id, n] of d.punya) P(id).punya = n;
        const names = d.with.map(id => esc(P(id).name)).join(', ');
        toast(`Satsang! ${esc(p.name)} meets ${names} on ${d.cell}: punya ✿ for each`, ANIM.satsang * sp + 1000);
        if (!fast) { Sound.satsang(); await Board.satsang(d.cell, ANIM.satsang * sp); }
        log(p, `met ${names} in satsang ✿`);
        renderPanel();
        break;
      }
      case 'win': {
        const p = P(d.p);
        G.phase = 'won';
        Board.setActive(null);
        $('#turn-name').textContent = d.p === S.myId ? 'You reached Moksha!' : `${p.name} reached Moksha!`;
        $('#turn-sub').textContent = 'Liberation';
        toast(`🪔 ${esc(p.name)} reaches <b>Moksha</b>`, ANIM.win * sp);
        log(p, '<b>reached Moksha</b> 🪔');
        if (!fast) { Sound.win(); await Board.win(d.p, ANIM.win * sp); }
        break;
      }
      case 'left': { const p = P(d.p); if (p) { p.bot = true; renderPanel(); } break; }
      case 'end': { G.ended = true; G.summary = d; await sleep(400); showEnd(d); break; }
    }
  }

  function setupGame(d, isSync) {
    const src = S.src;
    if (src === 'online' && S.local) S.local.stop();
    S.mode = src;
    S.myId = src === 'online' ? S.socketId : 'me';
    S.offset = src === 'online' ? S.serverOffset : 0;
    if (src === 'online' && !S.synced) syncClock();
    Sound.init();
    const players = new Map(d.players.map(p => [p.id, Object.assign({}, p, { ladders: (p.ladders || []).slice(), vices: (p.vices || []).slice(), wise: p.wise || 0, unwise: p.unwise || 0 })]));
    S.G = {
      players, order: d.players.map(p => p.id), speed: d.speed || 1, turn: d.turn, phase: d.phase,
      deadline: d.deadline, timerLen: E.TIMERS.roll * (d.speed || 1), quiz: null, me: players.get(S.myId) || null, ended: false
    };
    S.view = 'game';
    hideScreens();
    $('#app').classList.remove('hidden', 'preview');
    $('#log').innerHTML = '';
    hideQuiz();
    fit();
    Board.setPlayers(d.players);
    Board.setActive(d.turn || null);
    Dice.set(1);
    renderPanel();
    $('#turn-name').textContent = S.G.me ? 'Get ready' : 'Watching';
    $('#turn-sub').textContent = S.G.me ? 'The seekers gather at the start…' : 'You will play in the next game';
    if (isSync && d.quiz) { S.G.quiz = d.quiz; S.G.phase = 'quiz'; showQuiz(d.quiz); }
    if (!isSync) Sound.conch();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  // ------------------------------------------------------------------ panel
  function renderPanel() {
    const G = S.G;
    if (!G) return;
    $('#plist').innerHTML = G.order.map(id => {
      const p = G.players.get(id);
      const tag = id === S.myId ? ' <small>(you)</small>' : p.bot ? ' <small>(bot)</small>' : '';
      return `<li class="${id === G.turn && G.phase !== 'won' ? 'active' : ''}">${dot(p.color, 26)}
        <div style="min-width:0"><div class="pname">${esc(p.name)}${tag}</div>
        <div class="pinfo"><span class="punya">${'✿'.repeat(p.punya || 0) || '·'}</span> punya · ${p.ladders.length} virtue${p.ladders.length === 1 ? '' : 's'}</div></div>
        <div class="pcell"><b>${p.pos || '–'}</b><span>${p.pos ? 'square' : 'start'}</span></div></li>`;
    }).join('');
    updateRollButton();
  }
  function updateRollButton() {
    const G = S.G, b = $('#btn-roll');
    const can = !!(G && !G.ended && G.turn === S.myId && G.phase === 'roll' && !running && !Q.length);
    b.disabled = !can;
    b.classList.toggle('ready', can);
  }
  function log(p, html) {
    const li = document.createElement('li');
    li.style.setProperty('--c', COLOR[p.color]);
    li.innerHTML = `<b>${esc(p.name)}</b> ${html}`;
    const ol = $('#log');
    ol.prepend(li);
    while (ol.children.length > 7) ol.lastChild.remove();
  }
  function renderLegend() {
    const v = E.LADDERS.map(l => { const V = E.VIRTUES[l.v]; return `<div><b class="v">${V.name}</b> ${V.dev}<br>${V.en} · ${l.from}→${l.to}</div>`; }).join('');
    const x = E.SNAKES.map(s => { const V = E.VICES[s.v]; return `<div><b class="x">${V.name}</b> ${V.dev}<br>${V.en} · ${s.from}→${s.to}</div>`; }).join('');
    $('#legend').innerHTML = `<div class="lg">${v}</div><div class="lg" style="margin-top:10px">${x}</div>`;
  }

  // ------------------------------------------------------------------ quiz
  let answered = false;
  function showQuiz(d) {
    const G = S.G, V = E.VICES[d.v], mine = d.p === S.myId, p = G.players.get(d.p);
    answered = false;
    $('#q-dev').textContent = V.dev;
    $('#q-name').textContent = V.name;
    $('#q-en').textContent = '· ' + V.en;
    $('#q-about').textContent = V.about;
    $('#q-ask').textContent = mine ? `Which virtue overcomes ${V.name}?` : `${p.name} must name the virtue that overcomes ${V.name}…`;
    $('#q-opts').innerHTML = d.options.map((c, i) => {
      const Cu = E.CURES[c];
      return `<button data-i="${i}" ${mine ? '' : 'disabled'}><span class="k">${i + 1}</span><span>${Cu.name}<small>${Cu.dev} · ${esc(Cu.en)}</small></span></button>`;
    }).join('');
    $('#q-opts').querySelectorAll('button').forEach(b => { b.onclick = () => pick(Number(b.dataset.i)); });
    const foot = $('#q-foot');
    foot.className = 'qfoot';
    foot.textContent = mine ? 'The snake takes you to its tail. Name its antidote to earn a punya ✿, which gives you a bonus roll.' : 'Think along: which would you choose?';
    $('#quiz').classList.remove('hidden');
    $('#turn-sub').textContent = `${V.name} (${V.en}) has caught ${mine ? 'you' : p.name}`;
    Sound.turn();
  }
  function pick(i) {
    const G = S.G;
    if (!G || !G.quiz || G.quiz.p !== S.myId || answered) return;
    answered = true;
    $('#q-opts').querySelectorAll('button').forEach(b => { b.disabled = true; });
    $(`#q-opts button[data-i="${i}"]`).style.outline = '2px solid #fff';
    act.answer(i);
  }
  function revealQuiz(d) {
    const G = S.G;
    if ($('#quiz').classList.contains('hidden') && G.quiz) showQuiz(G.quiz);
    const btns = $('#q-opts').querySelectorAll('button');
    btns.forEach(b => { b.disabled = true; });
    if (btns[d.correctIndex]) btns[d.correctIndex].classList.add('right');
    if (!d.correct && d.choice >= 0 && btns[d.choice]) btns[d.choice].classList.add('wrong');
    const V = E.VICES[d.v], Cu = E.CURES[d.cure], mine = d.p === S.myId, who = mine ? 'You' : G.players.get(d.p).name;
    const foot = $('#q-foot');
    foot.className = 'qfoot ' + (d.correct ? 'good' : 'bad');
    foot.textContent = d.correct
      ? `Right! ${Cu.name} (${Cu.en.toLowerCase()}) overcomes ${V.name}. ${who} slide${mine ? '' : 's'} to the tail (${d.from} → ${d.to}) but earn${mine ? '' : 's'} a punya ✿: a bonus roll.`
      : `${d.timeout ? 'Time ran out. ' : ''}${Cu.name} (${Cu.en.toLowerCase()}) overcomes ${V.name}. ${who} slide${mine ? '' : 's'} down: ${d.from} → ${d.to}.`;
    G.quiz = null;
  }
  function hideQuiz() { $('#quiz').classList.add('hidden'); }

  // ------------------------------------------------------------------ end screen
  function showEnd(d) {
    S.view = 'end';
    const G = S.G;
    const w = d.ranking[0];
    const mine = d.winner === S.myId;
    const rows = d.ranking.map((p, i) => {
      const virt = p.ladders.map(v => `<span class="chip v">${E.VIRTUES[v].name}</span>`).join('') || '<span class="chip v" style="opacity:.5">none</span>';
      const vic = p.vices.map(v => `<span class="chip x">${E.VICES[v].name}</span>`).join('') || '<span class="chip x" style="opacity:.5">none</span>';
      const q = p.wise + p.unwise;
      return `<tr class="${p.id === S.myId ? 'me' : ''}"><td class="num">${i + 1}</td>
        <td><span class="who">${dot(p.color, 18)}${esc(p.name)}${p.bot ? ' <small>(bot)</small>' : ''}</span></td>
        <td class="num">${p.pos === 100 ? '🪔 100' : p.pos}</td><td><div class="chips">${virt}</div></td><td><div class="chips">${vic}</div></td>
        <td class="num">${q ? `${p.wise}/${q}` : '–'}</td><td class="num">${p.bonus}</td></tr>`;
    }).join('');
    const lessons = Object.entries(E.VICES).map(([k, V]) => {
      const Cu = E.CURES[V.cure];
      return `<div class="lesson"><span class="lx">${V.name}</span> <span class="ld">${V.dev} · ${V.en}</span><span class="arrow">→</span><span class="lv">${Cu.name}</span> <span class="ld">${Cu.dev} · ${esc(Cu.en)}</span><div class="ld" style="margin-top:3px">${esc(V.about)}</div></div>`;
    }).join('');
    $('#end-body').innerHTML = `
      <div class="lotus-mark"></div>
      <div class="win-title">${mine ? 'You reached Moksha!' : `${esc(w.name)} reached Moksha!`}</div>
      <div class="win-sub">${mine ? 'Liberation, with an exact roll. Well played, seeker.' : 'The journey ends for this game. Every square was a lesson.'}</div>
      <div class="tablewrap"><table class="rank"><thead><tr><th>#</th><th>Seeker</th><th class="num">Square</th><th>Virtues climbed</th><th>Vices met</th><th class="num">Antidotes</th><th class="num">Bonus rolls</th></tr></thead><tbody>${rows}</tbody></table></div>
      <h4>Each vice and the virtue that overcomes it</h4>
      <div class="lessons">${lessons}</div>
      <div class="reflect">The board is a map of a life: virtues lift us, vices pull us back, and the last step to liberation cannot be forced, it needs the exact roll. Knowing the antidote and meeting fellow seekers along the way help us rise again after every fall.</div>
      <div class="row" id="end-actions" style="margin-top:16px"></div>`;
    renderEndActions();
    show('screen-end');
  }
  function renderEndActions() {
    const box = $('#end-actions');
    if (!box) return;
    if (S.mode === 'local') box.innerHTML = '<button id="ea-again" class="primary">Play again</button><button id="ea-home">Home</button>';
    else {
      const isHost = S.room && S.room.host === S.socketId;
      box.innerHTML = isHost ? '<button id="ea-again" class="primary">Play again</button><button id="ea-room">Back to room</button>'
        : '<div class="note">Waiting for the host to start the next game…</div><button id="ea-leave">Leave room</button>';
    }
    const on = (id, fn) => { const b = document.getElementById(id); if (b) b.onclick = fn; };
    on('ea-again', () => { Sound.init(); if (S.mode === 'local') startSolo(); else S.net.emit('start'); });
    on('ea-home', goHome);
    on('ea-room', () => S.net.emit('lobby'));
    on('ea-leave', () => { leaveRoom(); goHome(); });
  }

  // ------------------------------------------------------------------ input, layout, loop
  $('#btn-roll').onclick = () => {
    const G = S.G;
    if (!G || G.turn !== S.myId || G.phase !== 'roll' || running) return;
    Sound.init();
    G.phase = 'sent';
    updateRollButton();
    act.roll();
  };
  document.addEventListener('keydown', e => {
    if (e.repeat) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') { if (e.key === 'Enter' && e.target.id === 'in-code') $('#btn-join').click(); return; }
    if (S.view !== 'game') return;
    if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); if (!$('#btn-roll').disabled) $('#btn-roll').click(); }
    if (['1', '2', '3'].includes(e.key) && !$('#quiz').classList.contains('hidden')) pick(Number(e.key) - 1);
  });
  function fit() {
    const wrap = $('#board-wrap');
    if (!wrap || $('#app').classList.contains('hidden')) return;
    void wrap.offsetWidth;
    const narrow = window.innerWidth <= 860;
    const size = narrow ? Math.min(wrap.clientWidth - 16, 720) : Math.min(wrap.clientWidth - 28, wrap.clientHeight - 28);
    if (Math.abs(size - Board.size) > 1) Board.resize(size);
  }
  window.addEventListener('resize', fit);
  Board.onHop = () => Sound.hop();
  // tapping the board rolls too (handy on phones, where the button sits below the board)
  $('#board').addEventListener('click', () => { if (S.view === 'game' && !$('#btn-roll').disabled) $('#btn-roll').click(); });

  $('#btn-create').onclick = async () => {
    Sound.init();
    const name = playerName(true);
    if (!name || !S.net) return;
    $('#btn-create').disabled = true;
    const r = await S.net.call('create', { name });
    $('#btn-create').disabled = false;
    if (r.error) return msg(r.error);
    S.mode = 'online'; S.room = null;
    setUrlRoom(r.code);
    $('#room-code').textContent = r.code;
    enterRoom();
  };
  $('#btn-join').onclick = async () => {
    Sound.init();
    const name = playerName(true);
    if (!name || !S.net) return;
    const code = $('#in-code').value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) { msg('Enter the 4-letter room code.'); $('#in-code').focus(); return; }
    $('#btn-join').disabled = true;
    const r = await S.net.call('join', { code, name });
    $('#btn-join').disabled = false;
    if (r.error) return msg(r.error);
    S.mode = 'online';
    setUrlRoom(r.code);
    $('#room-code').textContent = r.code;
    if (S.view !== 'game') enterRoom();
  };
  $('#btn-solo').onclick = () => { Sound.init(); startSolo(); };
  $('#sel-solo').value = ['2', '3', '4'].includes(store('mp-solo')) ? store('mp-solo') : '4';
  $('#sel-solo').onchange = e => store('mp-solo', e.target.value);
  $('#sel-total').onchange = e => S.net && S.net.emit('total', Number(e.target.value));
  $('#btn-start').onclick = () => { Sound.init(); if (S.net) S.net.emit('start'); };
  $('#btn-leave').onclick = () => { leaveRoom(); goHome(); };
  $('#btn-copy').onclick = async () => {
    const link = `${location.origin}${location.pathname}?room=${S.room ? S.room.code : ''}`;
    try { await navigator.clipboard.writeText(link); msg('Invite link copied. Share it with your Kul!', '#room-msg'); } catch (e) { msg(link, '#room-msg'); }
  };
  const muteBtn = $('#mute');
  const paintMute = () => { muteBtn.textContent = Sound.muted ? '🔇' : '🔊'; };
  muteBtn.onclick = () => { Sound.init(); Sound.setMuted(!Sound.muted); paintMute(); muteBtn.blur(); };
  paintMute();

  $('#in-name').value = store('mp-name') || '';
  try {
    const rc = new URLSearchParams(location.search).get('room');
    if (rc) { $('#in-code').value = rc.toUpperCase().slice(0, 4); msg(`Room ${rc.toUpperCase()}: enter your name and press Join Room.`); }
  } catch (e) { /* ignore */ }
  renderLegend();
  S.net = makeOnline();
  if (!S.net) {
    document.querySelectorAll('.online-only').forEach(el => el.classList.add('hidden'));
    $('#offline-note').classList.remove('hidden');
  }
  setInterval(() => { if (S.net && (!S.G || S.G.ended)) syncClock(); }, 30000);
  if (DEBUG.on) window.__MP = { S, now, Q, act };
  goHome();

  function frame() {
    requestAnimationFrame(frame);
    const G = S.G;
    if (!$('#app').classList.contains('hidden')) Board.draw();
    if (G && S.view !== 'home') {
      // turn / quiz timer
      const left = Math.max(0, (G.deadline || 0) - now());
      const frac = (G.phase === 'roll' || G.phase === 'quiz') && G.timerLen ? Math.min(1, left / G.timerLen) : 0;
      $('#ring').style.strokeDashoffset = String(119.4 * (1 - frac));
      if (G.phase === 'quiz' && G.quiz) $('#q-bar').style.width = (100 * Math.min(1, left / (G.quiz.deadline - G.quiz.shownAt))) + '%';
    }
  }
  requestAnimationFrame(frame);
})();

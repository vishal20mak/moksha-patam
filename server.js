// Moksha Patam: multiplayer server (Express + Socket.io). One engine per room, 2 to 4 players.
const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const Engine = require('./shared/engine');

const PORT = process.env.PORT || 3000;
const SPEED = Number(process.env.GAME_SPEED) || 1; // only for tests

const app = express();
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000 });

app.use(express.static(path.join(__dirname, 'public')));
app.get('/shared/engine.js', (req, res) => res.sendFile(path.join(__dirname, 'shared', 'engine.js')));
app.get('/health', (req, res) => res.send('ok'));

const rooms = new Map();
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => { let c; do { c = Array.from({ length: 4 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join(''); } while (rooms.has(c)); return c; };
const cleanName = n => String(n || '').replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Sadhaka';
const running = r => !!(r.game && r.game.state === 'playing');

function roomState(r) {
  return { code: r.code, host: r.host, total: r.total, inGame: running(r), players: [...r.members.values()].map(m => ({ id: m.id, name: m.name })) };
}
const broadcastRoom = r => io.to(r.code).emit('room', roomState(r));

function joinRoom(socket, r, name) {
  leaveRoom(socket);
  if (r.members.size >= Engine.MAX_PLAYERS) return { error: 'This room is full (4 players).' };
  r.members.set(socket.id, { id: socket.id, name: cleanName(name) });
  socket.join(r.code);
  socket.data.room = r.code;
  if (!r.host) r.host = socket.id;
  broadcastRoom(r);
  if (running(r)) socket.emit('ev', [['sync', r.game.publicState()]]); // watch now, play next game
  return { ok: true, code: r.code, you: socket.id };
}

function leaveRoom(socket) {
  const code = socket.data.room;
  if (!code) return;
  socket.data.room = null;
  socket.leave(code);
  const r = rooms.get(code);
  if (!r) return;
  r.members.delete(socket.id);
  if (running(r) && r.game.get(socket.id)) { r.game.convertToBot(socket.id); flush(r); }
  if (r.host === socket.id) r.host = r.members.keys().next().value || null;
  if (r.members.size === 0) { stopGame(r); rooms.delete(code); return; }
  broadcastRoom(r);
}

function flush(r) { const out = r.game.drain(); if (out.length) io.to(r.code).emit('ev', out); }
function stopGame(r) { if (r.timer) clearInterval(r.timer); r.timer = null; }

function startGame(r) {
  stopGame(r);
  const g = new Engine.Game({ speed: SPEED });
  for (const m of r.members.values()) g.addPlayer(m.id, m.name, false);
  g.fillBots(r.total);
  g.start(Date.now());
  r.game = g;
  flush(r);
  broadcastRoom(r);
  r.timer = setInterval(() => {
    g.tick(Date.now());
    flush(r);
    if (g.state === 'ended') { stopGame(r); broadcastRoom(r); }
  }, 40);
}

const roomOf = socket => (socket.data.room ? rooms.get(socket.data.room) : null);

io.on('connection', socket => {
  socket.on('sync', (c, cb) => { if (typeof cb === 'function') cb({ c, s: Date.now() }); });
  socket.on('create', (d, cb) => {
    const r = { code: newCode(), host: null, total: 4, members: new Map(), game: null, timer: null };
    rooms.set(r.code, r);
    const res = joinRoom(socket, r, d && d.name);
    if (typeof cb === 'function') cb(res);
  });
  socket.on('join', (d, cb) => {
    const code = String((d && d.code) || '').toUpperCase().trim();
    const r = rooms.get(code);
    const res = r ? joinRoom(socket, r, d && d.name) : { error: 'Room ' + (code || '?') + ' was not found. Check the code.' };
    if (typeof cb === 'function') cb(res);
  });
  socket.on('leaveRoom', () => leaveRoom(socket));
  socket.on('total', n => {
    const r = roomOf(socket);
    if (!r || r.host !== socket.id) return;
    r.total = Math.max(2, Math.min(Engine.MAX_PLAYERS, Number(n) | 0));
    broadcastRoom(r);
  });
  socket.on('start', () => {
    const r = roomOf(socket);
    if (!r || r.host !== socket.id || running(r)) return;
    startGame(r);
  });
  socket.on('lobby', () => {
    const r = roomOf(socket);
    if (!r || r.host !== socket.id || running(r)) return;
    r.game = null;
    io.to(r.code).emit('toLobby');
    broadcastRoom(r);
  });
  socket.on('roll', () => {
    const r = roomOf(socket);
    if (!running(r)) return;
    if (r.game.roll(socket.id, Date.now())) flush(r);
  });
  socket.on('answer', i => {
    const r = roomOf(socket);
    if (!running(r)) return;
    if (r.game.answer(socket.id, Number(i) | 0, Date.now())) flush(r);
  });
  socket.on('disconnect', () => leaveRoom(socket));
});

server.listen(PORT, () => console.log(`Moksha Patam is open on http://localhost:${PORT}`));

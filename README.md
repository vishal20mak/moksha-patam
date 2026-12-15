# Moksha Patam: The Game of Virtues and Vices

A browser **multiplayer board game** for The All Hearts Game Jam, built on **Moksha Patam** (also called Gyan Chaupar), the old Indian game that later became Snakes & Ladders. Ladders are virtues that lift you, snakes are vices that pull you down, and square 100 is Moksha, liberation.

- **Multiplayer in the browser**: rooms with a 4-letter code or invite link, 2 to 4 players, bots fill empty seats. Works on laptops and phones (tap the board to roll).
- **Solo play** against 1 to 3 bots, so anyone (including judges) can play alone.
- **Vedantic India theme with real choices**: a snake always takes you down to its tail, but you can still name the virtue that overcomes that vice. The right answer earns a punya lotus ✿, which gives a bonus roll. The end screen teaches every vice → antidote pair.
- **Satsang**: land on a square where another seeker stands and everyone there receives a punya ✿. Meeting others helps everyone.
- **Non-violent**: nobody attacks anybody.
- **High visuals, no external assets**: the board is painted in code on a canvas (maroon-and-gold cloth border with lotus motifs, illustrated cobras in a different colour for each vice, golden ladders, a glowing Moksha lotus), a 3D CSS dice, animated tokens that hop, climb and slide, and synthesized sound (dice rattle, flute-like ladder phrase, temple bells, conch). No images or audio files, so no licensing issues.

## How to play

| | |
|---|---|
| Roll | Press **Space**, the **Roll** button, or tap the board. A **6** gives another roll (up to two in a row). If you don't roll within 15 s, the dice rolls for you. |
| Ladders (virtues) | Shraddha, Daya, Seva, Bhakti, Satya, Ahimsa, Dhyana, Gyana, Vairagya. Land at the foot and climb. |
| Snakes (vices) | Lobha, Alasya, Krodha, Matsarya, Moha, Mada, Kama, Ahankara. Landing on a snake's mouth always takes you to its tail. Choose that vice's antidote within 12 s (keys **1 2 3**) to earn a punya ✿. |
| Satsang | Land on another seeker's square: everyone there gets a punya ✿ (maximum 2). |
| Punya | After your move, a punya is spent automatically on a bonus roll. |
| Moksha | Reach 100 with an exact roll. Extra steps bounce you back. First to Moksha wins. |

| Vice | Antidote |
|---|---|
| Lobha (greed) | Santosha (contentment) |
| Alasya (laziness) | Tapas (disciplined effort) |
| Krodha (anger) | Kshama (forgiveness) |
| Matsarya (jealousy) | Mudita (joy in others' joy) |
| Moha (delusion) | Viveka (discernment) |
| Mada (pride) | Vinaya (humility) |
| Kama (craving) | Sanyama (restraint) |
| Ahankara (ego) | Samarpana (surrender) |

A game with 4 players takes about 4 to 6 minutes.

## Run it on your laptop

Needs Node.js 18 or newer.

```bash
npm install
npm start
# open http://localhost:3000 in two browser windows to test multiplayer
```

## Deploy (hosted link for the submission)

One Node.js web service (Express + Socket.io), so it needs a host that supports WebSockets. On **Render** (free):

1. Push this folder to a GitHub repository.
2. On render.com choose **New → Web Service** and connect the repository (or **New → Blueprint**; `render.yaml` is included).
3. Build command `npm install`, start command `npm start`, plan **Free**.
4. The deploy gives you a link like `https://moksha-patam.onrender.com`.

Free Render services sleep after 15 minutes without traffic and take about a minute to wake up, so open the link yourself a few minutes before anyone plays or judges.

For static-only hosts, `npm run build:solo` creates `dist/moksha-patam-solo.html`, a single file with solo play only.

## Tests

```bash
npm test
```

- `test/engine-sim.js`: 40 full games simulated without timers. It replays every event and checks positions, turn order, extra turns (only after a 6 or by spending a punya), quiz options, that every snake takes you to its tail, and that the board has no shared ladder/snake squares.
- `test/server-sim.js`: starts the real server and plays a fast game with socket clients: a correct answerer, a player who never rolls (the turn timer rolls for them), a player who leaves (a bot takes over) and a late joiner who watches.

## Project layout

```
server.js            Express + Socket.io: rooms, host controls, one engine per room
shared/engine.js     Rules, board, bots and timers. Runs on the server AND in the browser for solo play
public/index.html    Screens: home, room, game (board + side panel + quiz), end
public/style.css
public/js/board.js   Canvas board painting, tokens, hop / climb / slide animations, effects, tooltips
public/js/dice.js    CSS 3D dice
public/js/audio.js   Synthesized sounds
public/js/main.js    Networking, clock sync, animation queue, panel, quiz, end screen
```

The server is the authority: it rolls the dice, judges answers and waits for each animation's length before the next turn, so every screen shows the same moves at the same pace. Browsers play the events through an animation queue and skip animations if a tab falls behind.

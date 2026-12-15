// Builds dist/moksha-patam-solo.html: one self-contained file with Solo play only (no server needed).
// Handy as a backup link or a quick preview. Multiplayer needs `npm start` (server.js).
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
let html = read('public/index.html');
html = html.replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${read('public/style.css')}\n</style>`);
html = html.replace('<script src="/socket.io/socket.io.js"></script>\n', '');
for (const [src, file] of [
  ['/shared/engine.js', 'shared/engine.js'],
  ['js/audio.js', 'public/js/audio.js'],
  ['js/dice.js', 'public/js/dice.js'],
  ['js/board.js', 'public/js/board.js'],
  ['js/main.js', 'public/js/main.js']
]) {
  const tag = `<script src="${src}"></script>`;
  if (!html.includes(tag)) throw new Error('missing ' + tag);
  html = html.replace(tag, () => `<script>\n${read(file)}\n</script>`);
}
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist', 'moksha-patam-solo.html');
fs.writeFileSync(out, html);
console.log('wrote', path.relative(root, out), Math.round(html.length / 1024) + ' KB');

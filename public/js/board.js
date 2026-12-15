// Moksha Patam: the painted board (static layer) and everything that moves on it.
window.Board = (() => {
  const E = window.MokshaEngine;
  const cv = document.getElementById('board');
  const ctx = cv.getContext('2d');
  const base = document.createElement('canvas');
  const bx = base.getContext('2d');
  const tip = document.getElementById('tip');
  const COLOR = Object.fromEntries(E.COLORS.map(c => [c.id, c.hex]));
  let S = 0, DPR = 1, B = 40, C = 52; // S = 0 until the first resize
  const toks = new Map();
  let order = [], active = null, hover = 0;
  const fx = [], parts = [];
  const snakePts = new Map();
  let onHop = null;

  // ------------------------------------------------------------ helpers
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const easeIn = k => k * k;
  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const f = c => clamp(Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k), 0, 255);
    return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function topLeft(n) { const { row, col } = E.cellRC(n); return { x: B + col * C, y: B + (9 - row) * C }; }
  function center(n) {
    if (n <= 0) return { x: B * 0.5, y: S - B * 0.5 };
    const p = topLeft(n);
    return { x: p.x + C / 2, y: p.y + C / 2 };
  }
  function lotus(c, x, y, r, n, fill, stroke, rot) {
    c.save(); c.translate(x, y);
    for (let i = 0; i < n; i++) {
      c.save(); c.rotate((rot || -Math.PI / 2) + i * 2 * Math.PI / n);
      c.beginPath(); c.moveTo(r * 0.12, 0);
      c.quadraticCurveTo(r * 0.55, -r * 0.4, r, 0); c.quadraticCurveTo(r * 0.55, r * 0.4, r * 0.12, 0);
      c.fillStyle = fill; c.fill();
      if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); }
      c.restore();
    }
    c.beginPath(); c.arc(0, 0, r * 0.2, 0, 6.283); c.fillStyle = stroke || fill; c.fill();
    c.restore();
  }
  // a lotus seen from the side, petals fanning upward
  function lotusSide(c, x, y, r, open) {
    c.save(); c.translate(x, y);
    const layers = [[7, 1, '#f7a8c4', '#c2477a'], [5, 0.78, '#ffd0e0', '#d4588c'], [3, 0.55, '#fff1f6', '#e07aa2']];
    for (const [n, k, fill, edge] of layers) {
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i - (n - 1) / 2) * (0.42 + 0.18 * open) * (n === 3 ? 0.9 : 1);
        c.save(); c.rotate(a);
        c.beginPath(); c.moveTo(0, 0);
        c.quadraticCurveTo(r * k * 0.42, -r * k * 0.45, 0, -r * k);
        c.quadraticCurveTo(-r * k * 0.42, -r * k * 0.45, 0, 0);
        const g = c.createLinearGradient(0, 0, 0, -r * k);
        g.addColorStop(0, edge); g.addColorStop(1, fill);
        c.fillStyle = g; c.fill();
        c.strokeStyle = rgba('#7a1f45', 0.35); c.lineWidth = 0.8; c.stroke();
        c.restore();
      }
    }
    c.beginPath(); c.ellipse(0, r * 0.06, r * 0.75, r * 0.16, 0, 0, Math.PI);
    c.fillStyle = '#3f8f4a'; c.fill();
    c.restore();
  }

  // ------------------------------------------------------------ static board
  function renderBase() {
    base.width = base.height = Math.round(S * DPR);
    bx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawFrame();
    drawCells();
    E.LADDERS.forEach(drawLadder);
    E.SNAKES.forEach(drawSnake);
    drawLabels();
  }

  function drawFrame() {
    const g = bx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#801f22'); g.addColorStop(0.5, '#5c1416'); g.addColorStop(1, '#3a0a10');
    rr(bx, 0, 0, S, S, 14); bx.fillStyle = g; bx.fill();
    bx.save(); rr(bx, 0, 0, S, S, 14); bx.clip();
    bx.strokeStyle = 'rgba(255,255,255,0.03)'; bx.lineWidth = 1;
    for (let k = -S; k < S; k += 4) { bx.beginPath(); bx.moveTo(k, 0); bx.lineTo(k + S, S); bx.stroke(); }
    bx.restore();
    const line = (inset, w, a) => { bx.strokeStyle = `rgba(242,193,78,${a})`; bx.lineWidth = w; rr(bx, inset, inset, S - 2 * inset, S - 2 * inset, Math.max(2, 12 - inset / 2)); bx.stroke(); };
    line(5, 2, 0.9); line(9, 0.8, 0.6); line(B - 7, 0.8, 0.6); line(B - 3.5, 2, 0.9);
    // repeating lotus & diamond motifs on the band
    const mid = B / 2, L = S - 2 * B, n = Math.max(8, Math.round(L / (B * 0.9)));
    for (let side = 0; side < 4; side++) {
      for (let k = 0; k < n; k++) {
        const t = B + (k + 0.5) * L / n;
        const central = Math.abs(t - S / 2) < S * 0.2;
        if (central && (side === 0 || side === 2)) continue; // plaques
        const [x, y] = side === 0 ? [t, mid] : side === 1 ? [S - mid, t] : side === 2 ? [t, S - mid] : [mid, t];
        if (k % 2 === 0) lotus(bx, x, y, B * 0.26, 6, '#e9b949', '#a8741f', side * Math.PI / 2 - Math.PI / 2);
        else {
          bx.save(); bx.translate(x, y); bx.rotate(Math.PI / 4);
          bx.fillStyle = '#f2c14e'; bx.fillRect(-B * 0.07, -B * 0.07, B * 0.14, B * 0.14);
          bx.restore();
          bx.fillStyle = 'rgba(242,193,78,0.5)';
          for (const d of [-1, 1]) { bx.beginPath(); bx.arc(x + (side % 2 ? 0 : d * B * 0.2), y + (side % 2 ? d * B * 0.2 : 0), B * 0.035, 0, 6.283); bx.fill(); }
        }
      }
    }
    // corner medallions
    for (const [x, y] of [[mid, mid], [S - mid, mid], [mid, S - mid], [S - mid, S - mid]]) {
      const rg = bx.createRadialGradient(x, y, 2, x, y, B * 0.44);
      rg.addColorStop(0, '#ffe7a0'); rg.addColorStop(0.6, '#d99a2b'); rg.addColorStop(1, '#8a5310');
      bx.beginPath(); bx.arc(x, y, B * 0.43, 0, 6.283); bx.fillStyle = rg; bx.fill();
      bx.strokeStyle = '#5c1416'; bx.lineWidth = 1.5; bx.stroke();
      lotus(bx, x, y, B * 0.36, 8, 'rgba(92,20,22,0.85)', null);
      bx.beginPath(); bx.arc(x, y, B * 0.08, 0, 6.283); bx.fillStyle = '#ffe7a0'; bx.fill();
    }
    // plaques
    const plaque = (cy, text, size, w) => {
      bx.font = `700 ${size}px Cinzel, Georgia, serif`;
      const tw = Math.min(w || bx.measureText(text).width + size * 2, S * 0.7);
      rr(bx, S / 2 - tw / 2, cy - B * 0.32, tw, B * 0.64, B * 0.2);
      bx.fillStyle = '#3a0a10'; bx.fill(); bx.strokeStyle = '#f2c14e'; bx.lineWidth = 1.5; bx.stroke();
      bx.fillStyle = '#f7d27a'; bx.textAlign = 'center'; bx.textBaseline = 'middle';
      bx.fillText(text, S / 2, cy + 1);
    };
    bx.save();
    bx.font = `${Math.round(B * 0.36)}px "Noto Serif Devanagari", "Kohinoor Devanagari", serif`;
    plaque(mid, '', B * 0.34, S * 0.42);
    bx.fillStyle = '#f7d27a'; bx.textAlign = 'center'; bx.textBaseline = 'middle';
    bx.font = `${Math.round(B * 0.34)}px "Noto Serif Devanagari", "Kohinoor Devanagari", serif`;
    const dev = 'मोक्ष पटम्';
    const dw = bx.measureText(dev).width;
    bx.font = `700 ${Math.round(B * 0.3)}px Cinzel, Georgia, serif`;
    const en = 'MOKSHA PATAM', ew = bx.measureText(en).width, gap = B * 0.35;
    const x0 = S / 2 - (dw + gap + ew) / 2;
    bx.textAlign = 'left';
    bx.font = `${Math.round(B * 0.34)}px "Noto Serif Devanagari", "Kohinoor Devanagari", serif`;
    bx.fillText(dev, x0, mid + 1);
    bx.font = `700 ${Math.round(B * 0.3)}px Cinzel, Georgia, serif`;
    bx.fillText(en, x0 + dw + gap, mid + 2);
    bx.restore();
    plaque(S - mid, 'Ladders are virtues · Snakes are vices', Math.round(B * 0.22));
  }

  function drawCells() {
    const PAL = ['#f8e9c8', '#f2d29d', '#f7deb0', '#eec68b', '#faefd6'];
    for (let n = 1; n <= 100; n++) {
      const { row, col } = E.cellRC(n);
      const { x, y } = topLeft(n);
      bx.fillStyle = PAL[(row * 3 + col * 2) % 5];
      bx.fillRect(x, y, C, C);
      const g = bx.createRadialGradient(x + C * 0.4, y + C * 0.35, C * 0.05, x + C / 2, y + C / 2, C * 0.78);
      g.addColorStop(0, 'rgba(255,255,255,0.38)'); g.addColorStop(1, 'rgba(130,60,10,0.14)');
      bx.fillStyle = g; bx.fillRect(x, y, C, C);
      // tiny rangoli dots in the corners
      bx.fillStyle = 'rgba(160,80,20,0.18)';
      for (const [dx, dy] of [[0.88, 0.12], [0.12, 0.88], [0.88, 0.88]]) { bx.beginPath(); bx.arc(x + C * dx, y + C * dy, C * 0.025, 0, 6.283); bx.fill(); }
    }
    const tg = bx.createLinearGradient(0, B + 10 * C, 0, B);
    tg.addColorStop(0, 'rgba(150,40,20,0.16)'); tg.addColorStop(1, 'rgba(255,248,220,0.14)');
    bx.fillStyle = tg; bx.fillRect(B, B, 10 * C, 10 * C);
    bx.strokeStyle = 'rgba(122,62,18,0.42)'; bx.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      bx.beginPath(); bx.moveTo(B + i * C, B); bx.lineTo(B + i * C, B + 10 * C); bx.stroke();
      bx.beginPath(); bx.moveTo(B, B + i * C); bx.lineTo(B + 10 * C, B + i * C); bx.stroke();
    }
    bx.strokeStyle = '#c8891e'; bx.lineWidth = 2; bx.strokeRect(B, B, 10 * C, 10 * C);
    // Moksha square
    const m = topLeft(100);
    bx.save();
    bx.beginPath(); bx.rect(m.x, m.y, C, C); bx.clip();
    const mg = bx.createRadialGradient(m.x + C / 2, m.y + C * 0.55, 2, m.x + C / 2, m.y + C / 2, C * 0.75);
    mg.addColorStop(0, '#fffbe0'); mg.addColorStop(0.5, '#f7d36a'); mg.addColorStop(1, '#c8891e');
    bx.fillStyle = mg; bx.fillRect(m.x, m.y, C, C);
    bx.translate(m.x + C / 2, m.y + C * 0.58);
    for (let i = 0; i < 16; i++) {
      bx.rotate(Math.PI / 8);
      bx.beginPath(); bx.moveTo(0, 0); bx.lineTo(-C * 0.05, -C); bx.lineTo(C * 0.05, -C); bx.closePath();
      bx.fillStyle = 'rgba(255,255,255,0.28)'; bx.fill();
    }
    bx.restore();
    lotusSide(bx, m.x + C / 2, m.y + C * 0.72, C * 0.42, 1);
    bx.fillStyle = '#6a1218'; bx.textAlign = 'center'; bx.textBaseline = 'top';
    bx.font = `${Math.round(C * 0.22)}px "Noto Serif Devanagari", "Kohinoor Devanagari", serif`;
    bx.fillText('मोक्ष', m.x + C / 2, m.y + C * 0.03);
    // numbers
    bx.textAlign = 'left'; bx.textBaseline = 'top';
    bx.font = `700 ${Math.round(C * 0.19)}px Georgia, serif`;
    for (let n = 1; n < 100; n++) {
      const { x, y } = topLeft(n);
      bx.fillStyle = 'rgba(110,52,14,0.85)';
      bx.fillText(String(n), x + C * 0.07, y + C * 0.06);
    }
  }

  function drawLadder(l) {
    const A = center(l.from), Z = center(l.to);
    const dx = Z.x - A.x, dy = Z.y - A.y, len = Math.hypot(dx, dy);
    const ux = dx / len, uy = dy / len, nx = -uy, ny = ux, w = C * 0.15;
    const a = { x: A.x - ux * C * 0.12, y: A.y - uy * C * 0.12 }, z = { x: Z.x + ux * C * 0.12, y: Z.y + uy * C * 0.12 };
    const L2 = len + C * 0.24;
    const rungs = Math.max(3, Math.round(L2 / (C * 0.3)));
    const strokeAll = (rail, railW, rung, rungW) => {
      bx.lineCap = 'round';
      bx.strokeStyle = rung; bx.lineWidth = rungW;
      for (let k = 1; k < rungs; k++) {
        const px = a.x + ux * L2 * k / rungs, py = a.y + uy * L2 * k / rungs;
        bx.beginPath(); bx.moveTo(px + nx * w, py + ny * w); bx.lineTo(px - nx * w, py - ny * w); bx.stroke();
      }
      bx.strokeStyle = rail; bx.lineWidth = railW;
      for (const sd of [-1, 1]) {
        bx.beginPath(); bx.moveTo(a.x + nx * w * sd, a.y + ny * w * sd); bx.lineTo(z.x + nx * w * sd, z.y + ny * w * sd); bx.stroke();
      }
    };
    bx.save(); bx.translate(C * 0.06, C * 0.08); strokeAll('rgba(40,15,0,0.28)', C * 0.09, 'rgba(40,15,0,0.22)', C * 0.06); bx.restore();
    strokeAll('#7a4a0c', C * 0.09, '#8a5a14', C * 0.06);
    strokeAll('#e0a83e', C * 0.055, '#f0c25a', C * 0.035);
    bx.save(); bx.translate(-nx * C * 0.012, -ny * C * 0.012); strokeAll('rgba(255,245,190,0.75)', C * 0.016, 'rgba(255,245,190,0.6)', C * 0.012); bx.restore();
  }

  function snakeGeom(s, idx) {
    const H = center(s.from), T = center(s.to);
    const dx = T.x - H.x, dy = T.y - H.y, len = Math.hypot(dx, dy);
    const nx = -dy / len, ny = dx / len;
    const amp = Math.min(len * 0.2, C * 1.2) + C * 0.25;
    const sg = idx % 2 ? 1 : -1;
    const P1 = { x: H.x + dx * 0.3 + nx * amp * sg, y: H.y + dy * 0.3 + ny * amp * sg };
    const P2 = { x: H.x + dx * 0.7 - nx * amp * sg, y: H.y + dy * 0.7 - ny * amp * sg };
    const K = Math.max(48, Math.round(len / 3));
    const pts = [];
    for (let i = 0; i <= K; i++) {
      const t = i / K, u = 1 - t;
      pts.push({
        t,
        x: u * u * u * H.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * T.x,
        y: u * u * u * H.y + 3 * u * u * t * P1.y + 3 * u * t * t * P2.y + t * t * t * T.y
      });
    }
    for (let i = 0; i <= K; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(K, i + 1)];
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      pts[i].tx = (b.x - a.x) / l; pts[i].ty = (b.y - a.y) / l;
      pts[i].nx = -pts[i].ty; pts[i].ny = pts[i].tx;
    }
    return pts;
  }
  function drawSnake(s, idx) {
    const V = E.VICES[s.v];
    const pts = snakeGeom(s, idx);
    snakePts.set(s.from, pts);
    const K = pts.length - 1;
    const w = t => C * (t < 0.06 ? 0.085 + t * 1.0 : 0.145 * Math.pow(1 - t, 0.7) + 0.022);
    const poly = new Path2D();
    pts.forEach((p, i) => { const r = w(p.t); const x = p.x + p.nx * r, y = p.y + p.ny * r; i ? poly.lineTo(x, y) : poly.moveTo(x, y); });
    for (let i = K; i >= 0; i--) { const p = pts[i], r = w(p.t); poly.lineTo(p.x - p.nx * r, p.y - p.ny * r); }
    poly.closePath();
    bx.save();
    bx.shadowColor = 'rgba(20,0,0,0.4)'; bx.shadowBlur = 7; bx.shadowOffsetX = C * 0.05; bx.shadowOffsetY = C * 0.07;
    bx.fillStyle = V.color; bx.fill(poly);
    bx.restore();
    const g = bx.createLinearGradient(pts[0].x, pts[0].y, pts[K].x, pts[K].y);
    g.addColorStop(0, shade(V.color, 0.12)); g.addColorStop(1, shade(V.color, -0.35));
    bx.fillStyle = g; bx.fill(poly);
    bx.save(); bx.clip(poly);
    // painted pattern: dark diamonds and gold dots along the back
    for (let i = 4; i < K - 1; i += 3) {
      const p = pts[i], r = w(p.t);
      if ((i / 3) % 2 < 1) {
        bx.beginPath();
        bx.moveTo(p.x + p.tx * r * 0.8, p.y + p.ty * r * 0.8);
        bx.lineTo(p.x + p.nx * r * 0.55, p.y + p.ny * r * 0.55);
        bx.lineTo(p.x - p.tx * r * 0.8, p.y - p.ty * r * 0.8);
        bx.lineTo(p.x - p.nx * r * 0.55, p.y - p.ny * r * 0.55);
        bx.closePath(); bx.fillStyle = 'rgba(20,5,5,0.3)'; bx.fill();
      } else {
        bx.beginPath(); bx.arc(p.x, p.y, Math.max(0.8, r * 0.2), 0, 6.283);
        bx.fillStyle = 'rgba(255,226,140,0.85)'; bx.fill();
      }
    }
    // belly and highlight
    for (let i = 1; i <= K; i++) {
      const a = pts[i - 1], b = pts[i], r = w(b.t);
      bx.strokeStyle = 'rgba(255,240,205,0.45)'; bx.lineWidth = Math.max(0.8, r * 0.28);
      bx.beginPath(); bx.moveTo(a.x - a.nx * r * 0.62, a.y - a.ny * r * 0.62); bx.lineTo(b.x - b.nx * r * 0.62, b.y - b.ny * r * 0.62); bx.stroke();
      bx.strokeStyle = 'rgba(255,255,255,0.32)'; bx.lineWidth = Math.max(0.6, r * 0.12);
      bx.beginPath(); bx.moveTo(a.x + a.nx * r * 0.4, a.y + a.ny * r * 0.4); bx.lineTo(b.x + b.nx * r * 0.4, b.y + b.ny * r * 0.4); bx.stroke();
    }
    bx.restore();
    bx.strokeStyle = 'rgba(30,8,8,0.75)'; bx.lineWidth = 1.2; bx.stroke(poly);
    const dir = { x: pts[0].x - pts[4].x, y: pts[0].y - pts[4].y };
    drawHead(pts[0], Math.atan2(dir.y, dir.x), V.color);
  }
  function drawHead(P, ang, color) {
    bx.save();
    bx.translate(P.x, P.y); bx.rotate(ang); bx.scale(1.28, 1.28);
    bx.shadowColor = 'rgba(20,0,0,0.4)'; bx.shadowBlur = 6; bx.shadowOffsetX = 2; bx.shadowOffsetY = 3;
    // cobra hood
    const hg = bx.createRadialGradient(0, 0, 1, 0, 0, C * 0.26);
    hg.addColorStop(0, shade(color, 0.25)); hg.addColorStop(1, shade(color, -0.3));
    bx.beginPath(); bx.ellipse(-C * 0.02, 0, C * 0.17, C * 0.235, 0, 0, 6.283);
    bx.fillStyle = hg; bx.fill();
    bx.shadowColor = 'transparent';
    bx.strokeStyle = 'rgba(30,8,8,0.8)'; bx.lineWidth = 1.2; bx.stroke();
    bx.strokeStyle = 'rgba(255,240,200,0.75)'; bx.lineWidth = Math.max(1, C * 0.018);
    for (const sy of [-1, 1]) { bx.beginPath(); bx.arc(-C * 0.04, sy * C * 0.085, C * 0.045, 0, 6.283); bx.stroke(); }
    bx.beginPath(); bx.moveTo(-C * 0.04, -C * 0.04); bx.lineTo(-C * 0.04, C * 0.04); bx.stroke();
    // snout
    bx.beginPath(); bx.ellipse(C * 0.14, 0, C * 0.115, C * 0.085, 0, 0, 6.283);
    bx.fillStyle = shade(color, 0.18); bx.fill();
    bx.strokeStyle = 'rgba(30,8,8,0.8)'; bx.lineWidth = 1.1; bx.stroke();
    for (const sy of [-1, 1]) {
      bx.beginPath(); bx.arc(C * 0.165, sy * C * 0.048, C * 0.024, 0, 6.283); bx.fillStyle = '#ffd84a'; bx.fill();
      bx.beginPath(); bx.ellipse(C * 0.168, sy * C * 0.048, C * 0.007, C * 0.018, 0, 0, 6.283); bx.fillStyle = '#111'; bx.fill();
    }
    bx.strokeStyle = '#e5263a'; bx.lineWidth = Math.max(1, C * 0.016); bx.lineCap = 'round';
    bx.beginPath(); bx.moveTo(C * 0.25, 0); bx.lineTo(C * 0.33, 0); bx.lineTo(C * 0.37, -C * 0.03); bx.moveTo(C * 0.33, 0); bx.lineTo(C * 0.37, C * 0.03); bx.stroke();
    bx.restore();
  }

  function pill(x, y, text, fg, border) {
    bx.font = `800 ${Math.max(8, Math.round(C * 0.15))}px system-ui, sans-serif`;
    const tw = Math.min(bx.measureText(text).width, C * 0.96) + C * 0.12, h = C * 0.22;
    rr(bx, x - tw / 2, y - h / 2, tw, h, h / 2);
    bx.fillStyle = 'rgba(255,250,236,0.93)'; bx.fill();
    bx.strokeStyle = border; bx.lineWidth = 1; bx.stroke();
    bx.fillStyle = fg; bx.textAlign = 'center'; bx.textBaseline = 'middle';
    bx.fillText(text, x, y + 0.5, C * 0.94);
  }
  function drawLabels() {
    for (const l of E.LADDERS) { const p = topLeft(l.from); pill(p.x + C / 2, p.y + C * 0.84, E.VIRTUES[l.v].name, '#17663a', '#3fae6a'); }
    for (const s of E.SNAKES) { const p = topLeft(s.from); pill(p.x + C / 2, p.y + C * 0.84, E.VICES[s.v].name, '#a01d1d', '#e06060'); }
  }

  // ------------------------------------------------------------ tokens and animation
  function setPlayers(list) {
    toks.clear();
    order = list.map(p => p.id);
    for (const p of list) toks.set(p.id, { id: p.id, name: p.name, color: COLOR[p.color] || p.color, pos: p.pos || 0, anim: null });
  }
  function place(id, pos) { const t = toks.get(id); if (t) { t.pos = pos; t.anim = null; } }
  function setActive(id) { active = id; }
  function restXY(t) {
    const same = order.filter(id => { const o = toks.get(id); return o && !o.anim && o.pos === t.pos; });
    const i = same.indexOf(t.id), n = same.length;
    const c = center(t.pos);
    if (n <= 1) return c;
    const d = t.pos === 0 ? B * 0.2 : C * 0.19;
    if (n === 2) return { x: c.x + (i ? d : -d), y: c.y };
    return { x: c.x + (i % 2 ? d : -d), y: c.y + (i < 2 ? -d : d) };
  }
  function animate(id, dur, fn, done) {
    const t = toks.get(id);
    if (!t) return Promise.resolve();
    return new Promise(res => {
      t.anim = { start: performance.now(), dur, fn, res, done };
    });
  }
  function hop(id, from, path, stepMs) {
    const t = toks.get(id);
    if (!t) return Promise.resolve();
    let last = -1;
    const cells = [from].concat(path);
    return animate(id, path.length * stepMs, k => {
      const f = k * path.length, i = Math.min(path.length - 1, Math.floor(f)), fr = f - i;
      if (i !== last) { if (last >= 0 && onHop) onHop(); last = i; }
      const A = center(cells[i]), Z = center(cells[i + 1]);
      return { x: A.x + (Z.x - A.x) * fr, y: A.y + (Z.y - A.y) * fr - Math.sin(Math.PI * fr) * C * 0.38, lift: Math.sin(Math.PI * fr) };
    }, () => { t.pos = path[path.length - 1]; if (onHop) onHop(); });
  }
  function climb(id, from, to, ms) {
    const A = center(from), Z = center(to), t = toks.get(id);
    return animate(id, ms, k => {
      const e = ease(k);
      if (Math.random() < 0.6) parts.push({ x: A.x + (Z.x - A.x) * e + (Math.random() - 0.5) * C * 0.3, y: A.y + (Z.y - A.y) * e + (Math.random() - 0.5) * C * 0.3, vx: (Math.random() - 0.5) * 20, vy: 10 + Math.random() * 20, life: 0.9, max: 0.9, r: 1 + Math.random() * 2.2, color: Math.random() < 0.5 ? '#ffd84a' : '#fff3b0' });
      return { x: A.x + (Z.x - A.x) * e, y: A.y + (Z.y - A.y) * e, glow: Math.sin(Math.PI * k) };
    }, () => { if (t) t.pos = to; });
  }
  function slide(id, head, to, ms) {
    const pts = snakePts.get(head), t = toks.get(id);
    const S0 = E.snakeAt(head);
    if (!pts || !S0) { place(id, to); return Promise.resolve(); }
    const f = clamp((head - to) / (head - S0.to), 0, 1);
    const end = Math.round(f * (pts.length - 1));
    const Z = center(to);
    return animate(id, ms, k => {
      if (k < 0.82) {
        const e = easeIn(k / 0.82);
        const p = pts[Math.min(end, Math.round(e * end))];
        if (Math.random() < 0.5) parts.push({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 14, vy: -8 - Math.random() * 12, life: 0.8, max: 0.8, r: 2 + Math.random() * 3, color: '#3a1030', smoke: true });
        return { x: p.x, y: p.y, scale: 1 - 0.18 * Math.sin(Math.PI * e) };
      }
      const p = pts[end], e = (k - 0.82) / 0.18;
      return { x: p.x + (Z.x - p.x) * e, y: p.y + (Z.y - p.y) * e };
    }, () => { if (t) t.pos = to; });
  }
  function effect(type, data, ms) {
    fx.push(Object.assign({ type, start: performance.now(), dur: ms }, data));
    return new Promise(res => setTimeout(res, ms));
  }
  function shield(id, ms) {
    const t = toks.get(id);
    return effect('shield', { id, cell: t ? t.pos : 0 }, ms);
  }
  function satsang(cell, ms) {
    const c = center(cell);
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.283, v = 30 + Math.random() * 70;
      parts.push({ x: c.x, y: c.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, g: 40, life: 1.2, max: 1.2, r: 2 + Math.random() * 2.5, color: ['#ff9f1a', '#ffd32a', '#ffffff', '#ff6fa5'][i % 4], petal: true });
    }
    return effect('satsang', { cell }, ms);
  }
  function win(id, ms) {
    for (let i = 0; i < 160; i++) {
      parts.push({ x: Math.random() * S, y: -Math.random() * S * 0.6, vx: (Math.random() - 0.5) * 30, vy: 50 + Math.random() * 70, g: 10, life: 3.4, max: 3.4, r: 2.5 + Math.random() * 3, color: ['#ff9f1a', '#ffd32a', '#ff6b35', '#ffffff', '#ff6fa5'][i % 5], petal: true, spin: Math.random() * 6 });
    }
    return effect('win', { id }, ms);
  }

  function drawToken(x, y, color, label, opts) {
    const r = C * 0.2 * (opts.scale || 1) * (opts.small ? 0.78 : 1);
    if (opts.active) {
      const ph = (performance.now() % 1400) / 1400;
      ctx.beginPath(); ctx.arc(x, y, r * (1.4 + ph * 0.6), 0, 6.283);
      ctx.strokeStyle = rgba(color, 0.55 * (1 - ph)); ctx.lineWidth = 2.5; ctx.stroke();
    }
    if (opts.glow) {
      const gg = ctx.createRadialGradient(x, y, 1, x, y, r * 3);
      gg.addColorStop(0, `rgba(255,220,120,${0.6 * opts.glow})`); gg.addColorStop(1, 'rgba(255,220,120,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(x, y, r * 3, 0, 6.283); ctx.fill();
    }
    const lift = opts.lift || 0;
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.85 + lift * C * 0.38, r * (0.95 - lift * 0.3), r * (0.35 - lift * 0.1), 0, 0, 6.283);
    ctx.fillStyle = `rgba(40,10,0,${0.32 - lift * 0.15})`; ctx.fill();
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.05);
    g.addColorStop(0, shade(color, 0.6)); g.addColorStop(0.45, color); g.addColorStop(1, shade(color, -0.45));
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = opts.active ? 2.2 : 1.4; ctx.strokeStyle = opts.active ? '#ffe9a8' : 'rgba(50,15,0,0.75)'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(r * 1.05)}px system-ui, sans-serif`;
    ctx.fillText(label, x, y + 0.5);
    if (opts.active) {
      // a small diya flame above the seeker whose turn it is
      const fl = 1 + Math.sin(performance.now() * 0.02) * 0.08 + Math.sin(performance.now() * 0.033) * 0.05;
      const fy = y - r * 1.35;
      const fg = ctx.createRadialGradient(x, fy, 1, x, fy, r * 0.9);
      fg.addColorStop(0, 'rgba(255,230,120,0.9)'); fg.addColorStop(1, 'rgba(255,150,40,0)');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(x, fy, r * 0.9, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, fy - r * 0.62 * fl);
      ctx.quadraticCurveTo(x + r * 0.28, fy, x, fy + r * 0.22); ctx.quadraticCurveTo(x - r * 0.28, fy, x, fy - r * 0.62 * fl);
      ctx.fillStyle = '#ffb01f'; ctx.fill();
      ctx.beginPath(); ctx.ellipse(x, fy, r * 0.08, r * 0.18, 0, 0, 6.283); ctx.fillStyle = '#fff6c8'; ctx.fill();
    }
  }

  function draw() {
    if (!S) return;
    const now = performance.now();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, S, S);
    ctx.drawImage(base, 0, 0, S, S);
    if (hover > 0) {
      const p = topLeft(hover);
      ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(p.x, p.y, C, C);
      ctx.strokeStyle = 'rgba(242,193,78,0.9)'; ctx.lineWidth = 2; ctx.strokeRect(p.x + 1, p.y + 1, C - 2, C - 2);
    }
    // effects under tokens
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i], k = (now - f.start) / f.dur;
      if (k >= 1) { fx.splice(i, 1); continue; }
      if (f.type === 'shield') {
        const c = center(f.cell), r = C * (0.3 + k * 0.9);
        ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, 6.283);
        ctx.strokeStyle = `rgba(255,215,90,${1 - k})`; ctx.lineWidth = 4 * (1 - k) + 1; ctx.stroke();
        ctx.save(); ctx.globalAlpha = Math.sin(Math.PI * k);
        lotus(ctx, c.x, c.y - C * 0.55, C * 0.32, 8, '#ffd84a', '#c8891e');
        ctx.restore();
      } else if (f.type === 'satsang') {
        const c = center(f.cell);
        ctx.save(); ctx.globalAlpha = Math.sin(Math.PI * k);
        ctx.font = `700 ${Math.round(C * 0.3)}px Cinzel, Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(60,10,20,0.85)';
        ctx.strokeText('Satsang!', c.x, c.y - C * 0.6 - k * C * 0.3);
        ctx.fillStyle = '#ffe08a'; ctx.fillText('Satsang!', c.x, c.y - C * 0.6 - k * C * 0.3);
        ctx.restore();
      } else if (f.type === 'win') {
        const m = topLeft(100);
        const g = ctx.createRadialGradient(m.x + C / 2, m.y + C / 2, 2, m.x + C / 2, m.y + C / 2, C * 3);
        g.addColorStop(0, `rgba(255,236,150,${0.7 * Math.sin(Math.PI * Math.min(1, k * 1.4))})`); g.addColorStop(1, 'rgba(255,236,150,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
        lotusSide(ctx, m.x + C / 2, m.y + C * 0.8, C * (0.5 + 0.9 * ease(Math.min(1, k * 1.6))), Math.min(1, k * 2));
      }
    }
    // tokens: resting ones first, then the moving one on top
    const list = order.map(id => toks.get(id)).filter(Boolean);
    const moving = [];
    for (const t of list) {
      if (t.anim) { moving.push(t); continue; }
      const p = restXY(t);
      drawToken(p.x, p.y, t.color, t.name.charAt(0).toUpperCase(), { active: t.id === active, small: t.pos === 0 });
    }
    for (const t of moving) {
      const a = t.anim, k = Math.min(1, (now - a.start) / a.dur);
      const s = a.fn(k);
      drawToken(s.x, s.y, t.color, t.name.charAt(0).toUpperCase(), { active: t.id === active, lift: s.lift, glow: s.glow, scale: s.scale });
      if (k >= 1) { t.anim = null; if (a.done) a.done(); a.res(); }
    }
    // particles
    const dt = 1 / 60;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.vy += (p.g || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      const a = clamp(p.life / p.max, 0, 1);
      if (p.petal) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate((p.spin || 1) * p.life);
        ctx.fillStyle = rgba(p.color, a); ctx.beginPath(); ctx.ellipse(0, 0, p.r * 1.4, p.r * 0.7, 0, 0, 6.283); ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = p.smoke ? `rgba(58,16,48,${a * 0.5})` : rgba(p.color, a);
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
      }
    }
    if (parts.length > 600) parts.splice(0, parts.length - 600);
  }

  // ------------------------------------------------------------ hover tooltips
  function cellAt(x, y) {
    const col = Math.floor((x - B) / C), r = 9 - Math.floor((y - B) / C);
    if (col < 0 || col > 9 || r < 0 || r > 9) return 0;
    return r * 10 + (r % 2 === 0 ? col + 1 : 10 - col);
  }
  cv.addEventListener('mousemove', e => {
    const rect = cv.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const n = cellAt(x, y);
    const L = E.ladderAt(n), Sn = E.snakeAt(n);
    hover = (L || Sn || n === 100) ? n : 0;
    if (!hover) { tip.classList.add('hidden'); return; }
    let html;
    if (n === 100) html = '<b>Moksha</b><span class="tdev">मोक्ष</span><br>Liberation. Reach it with an exact roll.';
    else if (L) { const V = E.VIRTUES[L.v]; html = `<b>${V.name}</b><span class="tdev">${V.dev}</span> · ${V.en}<br>${V.about}<br><span class="c-v">Ladder ${L.from} → ${L.to}</span>`; }
    else { const V = E.VICES[Sn.v]; html = `<b>${V.name}</b><span class="tdev">${V.dev}</span> · ${V.en}<br>${V.about}<br><span class="c-x">Snake ${Sn.from} → ${Sn.to}</span>`; }
    tip.innerHTML = html;
    tip.classList.remove('hidden');
    const wrap = cv.parentElement.getBoundingClientRect();
    const tx = e.clientX - wrap.left + 14, ty = e.clientY - wrap.top + 14;
    tip.style.left = Math.min(tx, wrap.width - 240) + 'px';
    tip.style.top = Math.min(ty, wrap.height - 110) + 'px';
  });
  cv.addEventListener('mouseleave', () => { hover = 0; tip.classList.add('hidden'); });

  function resize(size) {
    S = Math.max(280, Math.floor(size));
    DPR = Math.min(2, window.devicePixelRatio || 1);
    cv.width = cv.height = Math.round(S * DPR);
    cv.style.width = cv.style.height = S + 'px';
    B = S * 0.075;
    C = (S - 2 * B) / 10;
    renderBase();
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => renderBase());

  return { resize, draw, setPlayers, place, setActive, hop, climb, slide, shield, satsang, win, set onHop(f) { onHop = f; }, get size() { return S; } };
})();

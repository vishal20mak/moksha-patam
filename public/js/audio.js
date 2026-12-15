// Moksha Patam: all sound synthesized with Web Audio (no files, no licensing issues).
window.Sound = (() => {
  let ctx = null, master = null, noiseBuf = null, muted = false;
  try { muted = localStorage.getItem('mp-muted') === '1'; } catch (e) { /* storage blocked */ }

  function init() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.8;
        master.connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { ctx = null; }
  }
  const T = () => ctx.currentTime;
  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function tone(t, freq, type, peak, dur, attack) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    env(g, t, attack || 0.005, peak, dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + (attack || 0.005) + dur + 0.05);
    return o;
  }
  function noise(t, dur, type, freq, q, peak) {
    const n = ctx.createBufferSource(); n.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); env(g, t, 0.002, peak, dur);
    n.connect(f); f.connect(g); g.connect(master); n.start(t); n.stop(t + dur + 0.05);
  }

  // wooden dice tumbling in a bowl
  function dice() {
    if (!ctx) return;
    const t = T();
    for (let i = 0; i < 9; i++) {
      const tt = t + i * 0.07 + Math.random() * 0.03;
      noise(tt, 0.05, 'bandpass', 1800 + Math.random() * 1600, 4, 0.25 * (1 - i / 11));
      tone(tt, 500 + Math.random() * 300, 'triangle', 0.06, 0.04);
    }
  }
  function hop() { if (!ctx) return; const t = T(); tone(t, 760, 'sine', 0.18, 0.08); noise(t, 0.03, 'highpass', 3000, 1, 0.05); }
  // rising pentatonic phrase, flute-like
  function ladder() {
    if (!ctx) return;
    const t = T();
    [523.25, 587.33, 659.25, 783.99, 880, 1046.5].forEach((f, i) => {
      const o = tone(t + i * 0.12, f, 'triangle', 0.16, 0.35, 0.02);
      o.frequency.setValueAtTime(f * 0.98, t + i * 0.12);
      o.frequency.linearRampToValueAtTime(f, t + i * 0.12 + 0.05);
    });
  }
  // sliding down: falling glide with a hiss
  function snake() {
    if (!ctx) return;
    const t = T();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(620, t); o.frequency.exponentialRampToValueAtTime(110, t + 1.4);
    env(g, t, 0.04, 0.25, 1.4);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 1.6);
    noise(t, 0.6, 'highpass', 5000, 0.8, 0.12);
  }
  function bell(t0, base) {
    if (!ctx) return;
    const t = t0 || T();
    const b = base || 659.25;
    [[1, 0.25], [2.41, 0.11], [3.9, 0.06], [5.43, 0.04]].forEach(([m, v]) => tone(t, b * m, 'sine', v, 2.4 / m + 0.3));
  }
  function chime() { if (!ctx) return; const t = T(); bell(t, 783.99); bell(t + 0.15, 1046.5); }
  function wrong() { if (!ctx) return; const t = T(); tone(t, 220, 'triangle', 0.22, 0.35); tone(t + 0.18, 165, 'triangle', 0.22, 0.5); }
  function satsang() { if (!ctx) return; const t = T(); bell(t, 523.25); bell(t + 0.12, 659.25); bell(t + 0.24, 783.99); }
  function shield() { if (!ctx) return; const t = T(); bell(t, 880); tone(t, 1320, 'sine', 0.08, 1.2, 0.05); }
  function turn() { if (!ctx) return; tone(T(), 988, 'sine', 0.1, 0.25); }
  // shankha (conch)
  function conch() {
    if (!ctx) return;
    const t = T();
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.35);
    g.gain.setValueAtTime(0.3, t + 1.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.4;
    f.connect(g); g.connect(master);
    const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 5.2; vg.gain.value = 3; vib.connect(vg);
    [[220, 1], [440, 0.35]].forEach(([fr, lv]) => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(fr * 0.94, t); o.frequency.linearRampToValueAtTime(fr, t + 0.4);
      vg.connect(o.frequency); og.gain.value = lv; o.connect(og); og.connect(f); o.start(t); o.stop(t + 2.4);
    });
    vib.start(t); vib.stop(t + 2.4);
  }
  function win() { if (!ctx) return; conch(); const t = T(); [0.6, 0.9, 1.2, 1.5].forEach((d, i) => bell(t + d, [523.25, 659.25, 783.99, 1046.5][i])); }

  function setMuted(m) {
    muted = m;
    try { localStorage.setItem('mp-muted', m ? '1' : '0'); } catch (e) { /* ignore */ }
    if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.05);
  }
  return { init, dice, hop, ladder, snake, bell, chime, wrong, satsang, shield, turn, conch, win, setMuted, get muted() { return muted; } };
})();

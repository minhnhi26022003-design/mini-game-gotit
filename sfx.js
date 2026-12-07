/* Sound: background music + effects. Web Audio (low latency, plays without a gesture once unlocked),
   with an <audio> fallback. Browsers only allow sound after the first tap/click on the page. */
(() => {
  const BASE = window.SFX_BASE || '/';
  const FILES = { bg: 'bg.mp3', spinHigh: 'spin-high.mp3', spinLow: 'spin-low.mp3', coin: 'coin.mp3', rank: 'rank.mp3', card: 'card.mp3', click: 'click.mp3', pop: 'pop.mp3', tap: 'tap.mp3', fanfare: 'fanfare.mp3', levelUp: 'levelup1.mp3', reveal: 'levelup3.mp3' };
  let ctx = null; let master = null; let fxBus = null; let bgGain = null; let bgSrc = null; let bgEl = null;
  const buf = {}; const live = new Set();
  let unlocked = false; let unlockedAt = 0; let wantBg = false; let bgVol = 0.18; const FX_VOL = 0.55;
  const st = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  let muted = st && st.getItem('aip_mute') === '1';
  const listeners = [];

  function setupCtx() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ctx.destination);
    fxBus = ctx.createGain(); fxBus.gain.value = FX_VOL; fxBus.connect(master);
    bgGain = ctx.createGain(); bgGain.gain.value = bgVol; bgGain.connect(master);
  }
  function load(name) {
    if (buf[name] || !ctx) return Promise.resolve(buf[name]);
    return fetch(BASE + FILES[name]).then((r) => r.arrayBuffer())
      .then((a) => new Promise((ok, no) => ctx.decodeAudioData(a, ok, no)))
      .then((b) => { buf[name] = b; return b; }).catch(() => null);
  }
  function unlock() {
    if (unlocked) return;
    setupCtx();
    if (ctx && ctx.state === 'suspended') ctx.resume();
    unlocked = true; unlockedAt = Date.now();
    Object.keys(FILES).filter((n) => n !== 'bg').forEach(load);
    if (wantBg) startBg();
    listeners.forEach((f) => f());
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, unlock, { capture: true, passive: true }));

  function startBg() {
    if (!unlocked || bgSrc || bgEl) return;
    if (ctx) {
      load('bg').then((b) => {
        if (!b || bgSrc || !wantBg) return;
        // keep the song going from where it was, even if this page is reloaded (position kept in window.name)
        const off = (bgPos() % b.duration) || 0;
        bgSrc = ctx.createBufferSource(); bgSrc.buffer = b; bgSrc.loop = true; bgSrc.connect(bgGain);
        bgGain.gain.setValueAtTime(0, ctx.currentTime); bgGain.gain.linearRampToValueAtTime(bgVol, ctx.currentTime + 2);
        bgSrc.start(0, off); const t0 = ctx.currentTime - off;
        setInterval(() => saveBgPos((ctx.currentTime - t0) % b.duration), 1000);
      });
    } else {
      bgEl = new Audio(BASE + FILES.bg); bgEl.loop = true; bgEl.volume = muted ? 0 : bgVol; bgEl.currentTime = bgPos(); bgEl.play().catch(() => {});
      setInterval(() => saveBgPos(bgEl.currentTime), 1000);
    }
  }

  // play an effect; returns a handle with stop(fadeMs)
  function play(name, vol = 1, opts = {}) {
    if (!unlocked || muted) return { stop() {} };
    if (ctx) {
      const b = buf[name];
      if (!b) { load(name); return { stop() {} }; }
      const src = ctx.createBufferSource(); src.buffer = b;
      const g = ctx.createGain(); g.gain.value = vol; src.connect(g); g.connect(fxBus);
      src.start(); const h = { src, g, keep: opts.keep };
      live.add(h); src.onended = () => live.delete(h);
      if (opts.duck) duck(opts.duck, b.duration);
      h.stop = (ms = 250) => { try { const t = ctx.currentTime; g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + ms / 1000); src.stop(t + ms / 1000 + 0.02); } catch (e) { /* already stopped */ } live.delete(h); };
      return h;
    }
    const a = new Audio(BASE + FILES[name]); a.volume = vol; a.play().catch(() => {});
    return { stop() { a.pause(); } };
  }
  function bgPos() { const m = /aipbg=([\d.]+)/.exec(window.name || ''); return m ? Number(m[1]) : 0; }
  function saveBgPos(x) { window.name = (window.name || '').replace(/;?aipbg=[\d.]+/, '') + `;aipbg=${x.toFixed(1)}`; }
  // lower the music softly while a big effect plays: fade down, hold, then fade back up slowly
  function duck(level, secs, fadeDown = 0.8, fadeUp = 1.8) {
    if (!ctx || !bgGain) return;
    const t = ctx.currentTime; const g = bgGain.gain;
    const cur = g.value; g.cancelScheduledValues(t); g.setValueAtTime(cur, t);
    const low = Math.min(cur, bgVol * level);
    g.linearRampToValueAtTime(low, t + fadeDown);
    g.setValueAtTime(low, t + Math.max(fadeDown, secs));
    g.linearRampToValueAtTime(bgVol, t + Math.max(fadeDown, secs) + fadeUp);
  }
  function stopFx(ms = 300) { [...live].forEach((h) => { if (!h.keep) h.stop(ms); }); }
  function setMuted(m) {
    muted = m; if (st) st.setItem('aip_mute', m ? '1' : '0');
    if (master) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.05);
    if (bgEl) bgEl.volume = m ? 0 : bgVol;
    listeners.forEach((f) => f());
  }

  window.SFX = {
    play, stopFx, duck,
    bg(on) { wantBg = on; if (on) startBg(); },
    get unlocked() { return unlocked; },
    get unlockedAt() { return unlockedAt; },
    get muted() { return muted; },
    setMuted, toggle() { setMuted(!muted); },
    onChange(f) { listeners.push(f); },
  };
})();

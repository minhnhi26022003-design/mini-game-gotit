/* Big screen (/screen) – shown on the projector */
(() => {
  const stage = document.getElementById('stage');
  const scene = document.getElementById('scene');
  const glow = document.getElementById('glow');
  const wm = document.getElementById('wm');
  const offline = document.getElementById('offline');
  const L = 'ABCD';
  const FC = ['red', 'blue', 'yellow', 'purple'];
  let S = null; let key = ''; let skew = 0; let timers = [];

  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const now = () => Date.now() + skew;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const clearLater = () => { timers.forEach(clearTimeout); timers = []; };
  const $ = (sel) => scene.querySelector(sel);
  const EL = (n) => (window.DEMO_EL && window.DEMO_EL[n]) || `/${n}.webp`;

  glow.innerHTML = '<i class="b1"></i><i class="b2"></i><i class="b3"></i>';
  glow.className = '';

  let scale = 1;
  function fit() {
    scale = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
    stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
  }
  window.addEventListener('resize', fit); fit();

  const socket = io({ transports: ['websocket', 'polling'] });
  socket.on('connect', () => { offline.classList.add('hidden'); socket.emit('screen:hello'); });
  socket.on('disconnect', () => offline.classList.remove('hidden'));
  socket.on('state', (st) => { skew = st.now - Date.now(); S = st; render(); });
  // sound: background music all game long; a small speaker button (outside the stage) to unlock / mute
  const snd = document.getElementById('snd');
  if (window.SFX && snd) {
    SFX.bg(true);
    const paint = () => { snd.classList.toggle('off', SFX.muted); snd.classList.toggle('needs', !SFX.unlocked); snd.querySelector('span').textContent = !SFX.unlocked ? 'Bấm để bật âm thanh' : SFX.muted ? 'Đang tắt tiếng' : ''; };
    snd.addEventListener('click', (e) => { e.stopPropagation(); if (Date.now() - SFX.unlockedAt > 800) SFX.toggle(); paint(); });
    SFX.onChange(paint); paint();
  }

  // ---------- building blocks ----------
  const ICON = { gift: ['el-gotit-gift', 'g-red'], scan: ['el-scanit-frame', 'g-mag'], hex: ['el-buzzit-hex', 'g-amb'], bubble: ['el-zgift-bubble', 'g-blu'] };
  // x, y, width, rotation(deg), z-index, drift duration(s)
  let floN = 0;
  const flo = (k, x, y, w, r, z, d, o = 1) => `<div class="flo ${ICON[k][1]}" data-ico="${k}" style="left:${x}px;top:${y}px;width:${w}px;--r:${r}deg;z-index:${z};--d:${d}s;opacity:${o}"><img src="${EL(ICON[k][0])}" alt=""><i class="gl" style="-webkit-mask-image:url('${EL(ICON[k][0])}');mask-image:url('${EL(ICON[k][0])}');--sd:${(floN++ % 4) * 1.6}s"></i></div>`;
  // same 4 positions on join / intro / end
  const iconsJoin = (low) => flo('gift', 300, 112, 330, 14, 4, 19) + flo('scan', 1150, 138, 170, 8, 6, 23, 0.78) + flo('bubble', 1088, 548, 220, -12, 6, 21, 0.78) + flo('hex', low ? 150 : 318, low ? 650 : 600, 165, -6, 6, 25, 0.78);
  const iconsHero = () => flo('gift', 1262, 108, 300, 14, 2, 19) + flo('bubble', 1300, 470, 200, -12, 2, 22) + flo('scan', 70, 560, 170, 8, 2, 24) + flo('hex', 1420, 690, 150, -6, 2, 26);
  // all 4 logo icons float in the corners during the game, different sizes and opacity
  const cornerIcon = () => flo('hex', -64, 300, 200, 22, 1, 20, 0.9) + flo('bubble', 1478, 196, 128, -10, 1, 24, 0.6) + flo('gift', 1418, 690, 200, 14, 1, 22, 0.8) + flo('scan', 46, 730, 118, 8, 1, 26, 0.5);
  let lateHidden = false;
  const LATE_PH = ['bet', 'lastcall', 'question', 'answering', 'votes', 'answer', 'moves', 'scores'];
  function lateQR() {
    const url = window.DEMO_PLAY_URL || `${location.origin}/play`;
    const qrSrc = window.DEMO_QR || `/qr.svg?d=${encodeURIComponent(`${url}?code=${encodeURIComponent(S.roomCode)}`)}`;
    const first = !lateQR.seen; lateQR.seen = true; // slide in only the first time, not on every scene
    return `<div class="lateqr ${lateHidden ? 'off' : ''} ${first ? '' : 'still'}" data-late><div class="tx"><div class="k">THAM GIA MUỘN? VẪN KỊP VÀO NHA:</div><div class="cd">${esc(S.roomCode)}</div>
      <div class="u"><span class="dots3"><i></i><i></i><i></i></span><span class="url">${esc(url.replace(/^https?:\/\//, '').toUpperCase())}</span><span class="hide">ẨN</span></div></div>
      <img class="q" src="${qrSrc}" alt="QR"></div><button class="latetab ${lateHidden ? 'on' : ''}" data-latetab>QR</button>`;
  }
  scene.addEventListener('click', (e) => {
    if (e.target.closest('[data-late]')) { lateHidden = true; } else if (e.target.closest('[data-latetab]')) { lateHidden = false; } else return;
    const a = $('[data-late]'); const b = $('[data-latetab]'); if (a) a.classList.toggle('off', lateHidden); if (b) b.classList.toggle('on', lateHidden);
  });
  // question text, with the first photo beside it when the question has photos
  const qInner = (q, big) => {
    const p = (q.photos || [])[0];
    return p ? `<div class="qrow2"><img class="qimg ${big ? 'big' : ''}" src="${esc(p)}" alt=""><div class="qt">${esc(q.question)}</div></div>` : `<div class="qt">${esc(q.question)}</div>`;
  };
  const capsule = (lbl, num, after) => after ? `<div class="capsule"><b data-num>${num ?? ''}</b>${lbl}</div>` : `<div class="capsule">${lbl}<b data-num>${num ?? ''}</b></div>`;
  const qOf = () => capsule('CÂU', `${S.qIndex + 1}/${S.qTotal}`);
  let sweepN = 0;
  const fcard = (color, inner, cls = '', css = '') => `<div class="fcard fc-${color} ${cls}" style="${css}"><div class="shine" style="--sd:${(sweepN++ % 4) * 0.7}s"></div><div class="in">${inner}</div></div>`;

  // ---------- marquee bulbs: a bright head runs forward, lighting every other bulb, lap after lap ----------
  let marquees = [];
  function perimeter(w, h, r, n) {
    const sx = w - 2 * r; const sy = h - 2 * r; const arc = (Math.PI * r) / 2;
    const segs = [['l', r, 0, sx, 0], ['a', w - r, r, -90], ['l', w, r, 0, sy], ['a', w - r, h - r, 0], ['l', w - r, h, -sx, 0], ['a', r, h - r, 90], ['l', 0, h - r, 0, -sy], ['a', r, r, 180]];
    const lens = segs.map((g) => (g[0] === 'l' ? Math.abs(g[3] + g[4]) : arc)); const L = lens.reduce((a, b) => a + b, 0);
    const pts = [];
    for (let k = 0; k < n; k++) {
      let d = (k * L) / n; let i = 0;
      while (i < segs.length - 1 && d > lens[i]) { d -= lens[i]; i++; }
      const g = segs[i]; const f = d / lens[i];
      if (g[0] === 'l') pts.push([g[1] + g[3] * f, g[2] + g[4] * f]);
      else { const a = ((g[3] + 90 * f) * Math.PI) / 180; pts.push([g[1] + r * Math.cos(a), g[2] + r * Math.sin(a)]); }
    }
    return pts;
  }
  function addChase(root) {
    root.querySelectorAll('[data-chase]').forEach((el) => {
      if (el.dataset.bulbs || !el.offsetWidth) return; // hidden: wait until shown
      el.dataset.bulbs = '1';
      const inside = el.dataset.chase.includes('in');
      const pad = inside ? -11 : -9; const r = inside ? 14 : 22;
      const w = el.offsetWidth + pad * 2; const h = el.offsetHeight + pad * 2;
      let n = Math.round((2 * (w + h) - (8 - 2 * Math.PI) * r) / 21); n -= n % 3;
      const pts = perimeter(w, h, r, n);
      const box = document.createElement('div'); box.className = `bulbs ${el.dataset.chase.includes('red') ? 'red' : ''}`;
      box.style.cssText = `left:${-pad}px;top:${-pad}px;width:${w}px;height:${h}px`;
      box.innerHTML = pts.map(([x, y]) => `<i style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px"></i>`).join('');
      el.appendChild(box);
      const corners = [[0, 0], [w, 0], [w, h], [0, h]];
      const dist = pts.map(([x, y]) => Math.min(...corners.map(([cx, cy]) => Math.hypot(x - cx, y - cy))));
      const maxD = Math.max(...dist);
      marquees.push({ els: [...box.children], dist, maxD, t0: performance.now(), phase: 0, last: 0 });
    });
  }
  // "loading" row: dots not reached yet are grey, passed ones turn gold, slowly, then start over
  function addRunner(els) { if (els.length) marquees.push({ els: [...els], fill: true, pos: -1, wait: 0, every: 8, t: 0 }); }
  setInterval(() => {
    const T = performance.now();
    marquees.forEach((m) => {
      if (!m.els[0] || !m.els[0].isConnected) return;
      if (m.fill) {
        if (++m.t % m.every) return;
        if (m.pos >= m.els.length - 1) { if (++m.wait < 4) return; m.wait = 0; m.pos = -1; m.els.forEach((e) => e.classList.remove('on', 'h0')); return; }
        m.pos++;
        m.els.forEach((e, i) => { e.classList.toggle('on', i < m.pos); e.classList.toggle('h0', i === m.pos); });
        return;
      }
      const age = T - m.t0;
      const INTRO = 650; const HOLD = 500; const STEP = 420;
      if (age < INTRO) { const lim = (age / INTRO) * m.maxD; m.els.forEach((e, i) => { if (m.dist[i] <= lim) e.classList.add('on'); }); return; }
      if (age < INTRO + HOLD) { if (!m.full) { m.full = true; m.els.forEach((e) => e.classList.add('on')); } return; }
      const ph = Math.floor((age - INTRO - HOLD) / STEP) % 3;
      if (ph === m.last && m.started) return;
      m.started = true; m.last = ph;
      m.els.forEach((e, i) => e.classList.toggle('on', (i + ph) % 3 === 0));
    });
  }, 50);

  function render() {
    if (!S) return;
    const c = S.config;
    wm.innerHTML = `<span>${esc(c.brandTop)}</span><span>${esc(c.brandBottom)}</span>`;
    const k = ['winners', 'first'].includes(S.phase) ? 'podium' : `${S.phase}:${S.qIndex}`;
    if (k !== key) {
      const first = !key; key = k; clearLater(); marquees = []; if (window.SFX) SFX.stopFx();
      // scenes morph into each other: the background stays put, shared pieces (icons, marquee frame, counters,
      // QR card) glide to their new place, the rest cross-fades. Falls back to a plain swap on older browsers.
      if (!first && document.startViewTransition && !document.hidden && !window.__noVT) {
        stage.classList.add('vt');
        const vt = document.startViewTransition(() => { build(); nameShared(); });
        vt.ready.catch(() => {}); vt.updateCallbackDone.catch(() => {});
        vt.finished.catch(() => {}).then(() => stage.classList.remove('vt'));
      } else { build(); nameShared(); }
    }
    update();
  }

  const bigWm = () => { const c = S.config; const t = `${String(c.brandTop).toUpperCase()}\n${String(c.brandBottom).toUpperCase()}`; return `<div class="intro-wm wordmark" data-t="${esc(t)}"><span>${esc(c.brandTop)}</span><span>${esc(c.brandBottom)}</span></div>`; };

  // ---------- build scene ----------
  function build() {
    const c = S.config; const q = S.q || {}; const ph = S.phase;
    let h = '';
    glow.className = '';
    switch (ph) {
      case 'ready':
      case 'lobby': {
        const url = window.DEMO_PLAY_URL || `${location.origin}/play`;
        const joinUrl = `${url}?code=${encodeURIComponent(S.roomCode)}`;
        const qrSrc = window.DEMO_QR || `/qr.svg?d=${encodeURIComponent(joinUrl)}`;
        h = `${iconsJoin()}
          <div class="join-names" data-names></div>
          <div class="invite" data-box>
            <h1>BẠN ĐƯỢC MỜI</h1>
            <div class="sub">CÙNG THAM GIA ${esc(String(c.gameTitle).toUpperCase())}</div>
            <div class="row">
              <div class="qr"><img src="${qrSrc}" alt="QR"></div>
              <div><div class="hint">Quét mã QR hoặc truy cập<br>${esc(url.replace(/^https?:\/\//, ''))}<br>để tham gia</div>
                <div class="code">${esc(S.roomCode)}</div></div>
            </div>
          </div>
          <div class="seated"><b data-seated>0</b><span class="mx">/${c.maxPlayers}</span> NGƯỜI ĐÃ THAM GIA<div class="bar"><i data-bar style="width:0"></i></div></div>`;
        placed = []; shownNames = new Set(); blockedCache = null;
        break;
      }
      case 'intro':
        h = `${iconsJoin()}${bigWm()}<div class="intro-sub">SẴN SÀNG ALL-IN CHƯA?</div>`;
        break;
      case 'rules':
      case 'wrap': {
        h = `${iconsJoin(true)}${bigWm()}
          <div class="pill-desc">${ph === 'rules' ? 'Trả lời câu hỏi, đặt bet điểm. Được ăn cả, ngã về zerooo.' : 'Trò chơi đã kết thúc. Cùng vỗ tay cho những Big Winner đêm nay nào!'}</div>`;
        break;
      }
      case 'bet':
        h = `${cornerIcon()}
          <div class="mq-wrap bet-panel rim" data-chase="gold"><div class="mq-tag">${esc(c.gameTitle)}</div>${fcard('yellow', `<div class="qn">CÂU HỎI ${S.qIndex + 1}</div><div class="tp">${esc(q.topic)}</div>`)}</div>
          <div class="bet-cta go">Hãy chọn mức bet.<small>Nếu tự tin với câu trả lời thì bet cao lên nhé!</small></div>
          ${(q.photos || []).length ? `<div class="photos">${q.photos.slice(0, 5).map((p) => `<img src="${esc(p)}" alt="">`).join('')}</div>` : ''}
          ${capsule('ĐÃ BET', '', true)}`;
        break;
      case 'lastcall':
        h = `${cornerIcon()}
          <div class="mq-wrap bet-panel rim mini" data-chase="gold"><div class="mq-tag">${esc(c.gameTitle)}</div>${fcard('yellow', `<div class="qn">${esc(q.topic)}</div>`)}</div>
          <div class="lastcall"><span>Cơ hội cuối</span><span>để bet!</span></div>
          <div class="dots" data-dots>${'<i></i>'.repeat(22)}</div>
          <div class="waiting">CÒN <b class="gt" data-wait></b> NGƯỜI CHƯA CHỐT</div>`;
        break;
      case 'question': {
        const ph1 = (q.photos || []).length > 0;
        h = `${cornerIcon()}
          <div data-a><div class="mq-wrap bet-panel rim grow" data-chase="gold"><div class="mq-tag">${esc(c.gameTitle)}</div>${fcard('yellow', `<div class="qn">CÂU HỎI ${S.qIndex + 1}</div><div class="tp">${esc(q.topic)}</div>`)}</div>
          <div class="closed-note fade-up" style="animation-delay:.6s">ĐÃ BET!</div></div>
          <div data-b class="hidden"><div class="mq-wrap q-card rim ${ph1 ? 'withph' : ''}" data-chase="gold"><div class="mq-tag">${esc(c.gameTitle)}</div>${fcard('red', qInner(q, true))}</div></div>
          ${qOf()}`;
        later(() => { const a = $('[data-a] .mq-wrap'); if (a) a.classList.add('flipout'); }, 2300);
        later(() => { const a = $('[data-a]'); const b = $('[data-b]'); if (a) a.classList.add('hidden'); if (b) { b.classList.remove('hidden'); b.querySelector('.mq-wrap').classList.add('flipin'); pyramidAll(); addChase(b); } }, 2700);
        break;
      }
      case 'answering':
      case 'votes':
      case 'answer': {
        const choices = q.choices || [];
        const pre = ph === 'answering' && now() < S.readyAt;
        h = `${cornerIcon()}
          <div class="mq-wrap top-banner rim ${ph === 'answering' ? 'fly' : ''}" data-chase="gold"><div class="mq-tag">${esc(c.gameTitle)}</div>${fcard('red', qInner(q, false))}</div>
          ${ph === 'answer' ? `<div class="rays pre rc-${FC[S.correct] || 'yellow'}" data-rays></div>` : ''}
          <div class="choices ${ph}" data-choices>${choices.map((t, i) => `
            <div class="ch ${L[i]}" data-ch="${i}">
              ${ph === 'answering' ? `<div class="ph0">${L[i]}</div>` : ''}
              ${fcard(FC[i], `<div class="badge">${L[i]}</div>${esc(t)}`, ph === 'answering' ? 'popin' : '', `animation-delay:${pre ? (0.6 + 0.7 * i).toFixed(2) : (0.05 * i).toFixed(2)}s`)}
              ${ph !== 'answering' ? statHTML(i) : ''}
            </div>`).join('')}</div>
          ${ph === 'answering' ? `<div class="getready hidden" data-ready></div>
            ${S.timerEnd ? `<div class="timer ${pre ? 'hidden' : ''}" data-timer><div class="ring"></div><div class="cover" data-cover></div><div class="t" data-t></div></div>` : ''}
            <div class="lockline"></div><div class="locked"><span class="v gt" data-locked></span><span class="of" data-of></span><span class="k">ĐÃ CHỐT ĐÁP ÁN</span></div>` : ph === 'votes' ? qOf() : ''}`;
        if (ph === 'answer') later(knockout, 30);
        if (pre && window.SFX) choices.forEach((_, i) => later(() => SFX.play('pop', 0.7), 600 + 700 * i + 120)); // one pop per answer as it appears
        break;
      }
      case 'moves': {
        const m = S.moves || {};
        h = `${cornerIcon()}<div class="moves">${moveHTML('w', 'Người “ăn” đậm nhất', m.win)}${moveHTML('d', 'Người “đói” nhất', m.drop)}</div>
          ${qOf()}`;
        if (window.SFX) SFX.duck(0.2, 6.2, 1.0, 2.5); // music fades down softly so the reels stand out, then comes back
        later(rollSlots, 400);
        break;
      }
      case 'scores': {
        glow.className = 'dim';
        const rows = (S.standings || []).slice(0, 10);
        h = `${cornerIcon()}<div class="board-title">BẢNG XẾP HẠNG</div>
          <div class="board">${rows.map((r, i) => rowHTML(r, 0.1 + i * 0.035)).join('') || '<div class="srow"><span class="nm" style="text-align:center;color:var(--mute)">Đang chờ người chơi tham gia</span></div>'}</div>`;
        if (window.SFX && rows.some((r) => r.prevRank && r.prevRank > r.rank)) later(() => SFX.play('levelUp', 0.8), 600); // someone climbed
        break;
      }
      case 'winners':
      case 'first': {
        const st = S.standings || [];
        const total = S.seated || st.length;
        const rest = st.slice(3, 10);
        const today = new Date(); const ds = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
        // name size: fit the longest word on one line, and up to 4 words on the card
        const nmSize = (nm) => { const w = Math.max(0, ...String(nm).split(' ').map((x) => x.length)); const L2 = String(nm).length; return Math.min(w > 7 ? 34 : w > 6 ? 38 : 46, L2 > 18 ? 32 : L2 > 11 ? 34 : 46); };
        const face = (r, n) => {
          const k = n === 1 ? ['Bạn là', 'Champion'] : n === 2 ? ['Xuất sắc', 'Runner-up'] : ['Đáng nể', '2nd Runner-up'];
          return `<div class="lg">${esc(c.brandTop)}<br>${esc(c.brandBottom)}</div><div class="k1">${k[0]}</div><div class="k2">${k[1]}</div>
            <div class="nm" style="font-size:${nmSize(r ? r.name : '')}px">${esc(r ? r.name : '—')}</div><div class="line"></div>
            <div class="ft"><div class="rk">${n}<small>/${total}</small></div><div class="rt"><b>${r ? r.points : 0} điểm</b>Hạng ${n}/${total}</div></div>`;
        };
        // champion: a "book" — the winner page underneath, a "?" cover page on top that gets its corner peeked and is then turned like a page
        const card = (n) => n === 1
          ? `<div class="wcard w1" data-w="1"><div class="fl"><div class="flip"><div class="face front">${face(st[0], 1)}</div><div class="face back"><div class="q">?</div></div><div class="curl"></div></div></div><div class="wflash"></div><div class="sparks">${Array.from({ length: 22 }, () => `<i style="left:${(-30 + Math.random() * 160).toFixed(0)}%;top:${(-12 + Math.random() * 124).toFixed(0)}%;animation-delay:${(Math.random() * 2).toFixed(2)}s;--s:${(0.5 + Math.random()).toFixed(2)}"></i>`).join('')}</div></div>`
          : `<div class="wcard w${n}" data-w="${n}"><div class="fl"><div class="flip"><div class="face front">${face(st[n - 1], n)}</div><div class="face back"><div class="q">?</div></div></div></div>${n === 1 ? `<div class="wflash"></div><div class="sparks">${Array.from({ length: 22 }, (_, i) => `<i style="left:${(-30 + Math.random() * 160).toFixed(0)}%;top:${(-12 + Math.random() * 124).toFixed(0)}%;animation-delay:${(Math.random() * 2).toFixed(2)}s;--s:${(0.5 + Math.random()).toFixed(2)}"></i>`).join('')}</div>` : ''}</div>`;
        h = `<div class="fin-title">KẾT QUẢ CHUNG CUỘC</div>
          <img class="wglow" data-wglow src="${EL('glow-orange')}" alt="">
          ${rest.length ? `<div class="rest">${rest.map((r, i) => rowHTML(r, 0.4 + i * 0.12, true)).join('')}</div>` : ''}
          ${st[2] ? card(3) : ''}${st[1] ? card(2) : ''}${card(1)}`;
        if (ph === 'winners') later(revealPodium, 50);
        else later(() => revealPodium(true), 50);
        break;
      }
      case 'end':
        h = `${iconsJoin(true)}${bigWm()}
          <div class="end-msg">CẢM ƠN CẢ NHÀ ĐÃ TÍCH CỰC THAM GIA.<br>CHÚNG TA CÙNG QUAY LẠI CHƯƠNG TRÌNH SAU ÍT PHÚT NHÉ</div>`;
        break;
      default: h = '';
    }
    if (LATE_PH.includes(ph)) h += lateQR();
    scene.innerHTML = `<div class="sc">${h}</div>`;
    const fin = () => { pyramidAll(); addChase(scene); addRunner(scene.querySelectorAll('[data-dots] i')); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => requestAnimationFrame(fin)); else requestAnimationFrame(fin);
  }

  // give the pieces that exist in both scenes the same name, so the browser morphs them (each name used once)
  function nameShared() {
    const used = new Set();
    const tag = (el, n) => { if (!el || used.has(n)) return; used.add(n); el.style.viewTransitionName = n; };
    scene.querySelectorAll('.flo[data-ico]').forEach((el) => tag(el, `ico-${el.dataset.ico}`));
    tag([...scene.querySelectorAll('.mq-wrap')].find((el) => !el.closest('.hidden')), 'frame');
    tag(scene.querySelector('.capsule'), 'capsule');
    tag(scene.querySelector('[data-late]'), 'lateqr');
    tag(scene.querySelector('.intro-wm'), 'wordmark');
  }

  // two-line texts: top line always shorter than the bottom line (no widow words)
  function pyramid(el) {
    if (!el || el.dataset.py) return; el.dataset.py = '1';
    const txt = el.textContent.replace(/\s+/g, ' ').trim(); if (!txt) return;
    const cs = getComputedStyle(el); const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.25;
    el.textContent = txt;
    if (el.offsetHeight < lh * 1.6) return; // one line
    const words = txt.split(' '); let k = 0;
    for (let i = 1; i < words.length; i++) if (words.slice(0, i).join(' ').length <= words.slice(i).join(' ').length) k = i;
    if (!k) return;
    el.innerHTML = `${esc(words.slice(0, k).join(' '))}<br>${esc(words.slice(k).join(' '))}`;
    if (el.offsetHeight > lh * 2.6) el.textContent = txt; // still 3+ lines: leave it to text-wrap:balance
  }
  function pyramidAll() { scene.querySelectorAll('.q-card .qt, .top-banner .qt, .pill-desc, .noright').forEach((el) => { if (el.offsetWidth) pyramid(el); }); }

  function rowHTML(r, delay, compact) {
    const mv = r.prevRank ? r.prevRank - r.rank : 0;
    const cls = !r.prevRank ? 'same' : mv > 0 ? 'up' : mv < 0 ? 'down' : 'same';
    const txt = compact || !r.prevRank ? '' : mv > 0 ? `▲ ${mv}` : mv < 0 ? `▼ ${-mv}` : '—';
    return `<div class="srow ${r.rank === 1 && !compact ? 'top1' : ''}" style="animation-delay:${delay}s"><span class="rk">${r.rank}</span><span class="nm">${esc(r.name)}</span>${compact ? '' : `<span class="mvm ${cls}">${txt}</span>`}<span class="pts">${r.points}</span></div>`;
  }

  function statHTML(i) {
    const v = (S.votes || [])[i] || { count: 0, stake: 0 };
    return `<div class="stat" style="animation-delay:${0.12 * i + 0.2}s">
      <div class="l1"><b>${v.count}</b> NGƯỜI <i>•</i> <b>${v.stake.toLocaleString('vi-VN')}</b> ĐIỂM</div>
      ${v.biggest ? `<div class="bb"><div class="av">${esc(v.biggest.name[0])}</div><div class="who"><small>Người chơi “sang” nhất</small>${esc(v.biggest.name)}</div><div class="amt">${v.biggest.bet}</div></div>` : '<div class="none">Không ai bet đáp án này</div>'}
    </div>`;
  }

  // keep the right answer + the most-picked wrong one (tie: more points bet stays), knock out the rest,
  // tease back and forth between the last two, then reveal at S.revealAt
  function knockout() {
    const correct = S.correct;
    const cards = [...scene.querySelectorAll('[data-ch]')];
    const box = $('[data-choices]');
    const card = (i) => cards.find((el) => Number(el.dataset.ch) === i);
    if (correct === -1 || correct === null) {
      cards.forEach((el) => el.classList.add('out'));
      const n = document.createElement('div'); n.className = 'noright'; n.textContent = 'Không có đáp án nào là đúng cả. Mọi người bảo toàn điểm số.';
      $('.sc').appendChild(n); return;
    }
    cards.forEach((el) => { const f = el.querySelector('.fcard'); if (f && !f.querySelector('.ring')) f.insertAdjacentHTML('beforeend', '<i class="ring"></i>'); });
    const v = (i) => (S.votes || [])[i] || { count: 0, stake: 0 };
    const wrong = cards.map((el) => Number(el.dataset.ch)).filter((i) => i !== correct)
      .sort((a, b) => v(a).count - v(b).count || v(a).stake - v(b).stake || b - a); // fewest picks first
    const losers = wrong.slice(0, Math.max(0, wrong.length - 1));
    const rival = wrong[wrong.length - 1];
    // positions are only moved with transform (GPU), the layout never changes
    const W = box.offsetWidth; const mid = (el) => el.offsetLeft + el.offsetWidth / 2;
    const move = (el, x, sc) => { if (el) el.style.transform = `translateX(${x - mid(el)}px) scale(${sc})`; };
    const duel = () => {
      const two = [correct, rival].filter((i) => i !== undefined).sort((a, b) => a - b).map(card);
      const half = (two[0].offsetWidth * 1.12) / 2 + 22;
      if (two.length === 2) { move(two[0], W / 2 - half, 1.12); move(two[1], W / 2 + half, 1.12); } else move(two[0], W / 2, 1.12);
      box.classList.add('duel');
    };
    let instant = false; let done = false;
    const reveal = () => {
      done = true;
      box.classList.remove('teasing'); cards.forEach((el) => el.classList.remove('hl', 'rise', 'fall'));
      const w = card(correct); const r = card(rival);
      if (r) r.classList.add('gone');
      if (w) { w.classList.add('win'); move(w, W / 2, 1.2); }
      if (window.SFX && !instant) SFX.play('reveal', 0.9, { duck: 0.35 });
      later(() => { const ry = $('[data-rays]'); if (ry) ry.classList.add('on'); }, 250);
    };
    const REVEAL_MS = S.revealMs || 10000; const tease = S.tease || 'plain';
    const start = (S.revealAt || now()) - REVEAL_MS; const at = (t, fn) => { const d = start + t - now(); if (d <= 0) fn(); else later(fn, d); };
    if (now() >= S.revealAt) { instant = true; cards.forEach((el) => { el.style.transition = 'none'; }); losers.forEach((i) => card(i).classList.add('out', 'gone')); duel(); reveal(); return; }
    losers.forEach((i, k) => { at(450 + k * 400, () => card(i).classList.add('out')); at(1050 + k * 400, () => card(i).classList.add('gone')); });
    const t0 = losers.length ? 1050 + 400 * losers.length + 150 : 400;
    at(t0, duel);
    if (rival !== undefined && tease !== 'instant') {
      // back-and-forth like a roulette: slow → very fast → slows right down and lands.
      // Odd rounds (questions 2 and 4) fake it: it lands on the WRONG one, which rises and stands there,
      // then sinks back while the right one lights up and rises. Only transform/opacity change (smooth on any GPU).
      const qi = S.qIndex || 0;
      const fake = tease === 'fake';
      const speed = [1, 0.96, 1.04, 0.98, 1.02][qi % 5];
      const base = fake
        ? [600, 450, 330, 240, 170, 125, 100, 90, 90, 110, 150, 220, 320, 460, 650, 900]
        : [650, 500, 380, 280, 200, 150, 120, 100, 90, 90, 100, 120, 150, 200, 280, 380, 500, 650, 850, 1100, 1350];
      // fit the chase so it ends right before the announcement (plain) or leaves a long hold on the wrong one (fake)
      const HOLD = fake ? 2600 : 600; // plain: lands on the right one, a short beat, announced
      const from = t0 + 900; const until = REVEAL_MS - HOLD;
      const sum = base.reduce((x, y) => x + y, 0);
      const k = Math.max(0.6, ((until - from) / sum)) * speed;
      const gaps = base.map((g) => Math.round(g * k));
      const lastOne = fake ? rival : correct; const other = fake ? correct : rival;
      let t = until - gaps.reduce((x, y) => x + y, 0); const n = gaps.length + 1; const seq = [];
      for (let j = 0; j < n; j++) { seq.push([t, (n - 1 - j) % 2 === 0 ? lastOne : other, j < gaps.length ? gaps[j] : 900]); if (j < gaps.length) t += gaps[j]; }
      const hl = (i, g) => {
        box.style.setProperty('--hlT', `${Math.max(90, Math.min(420, Math.round(g * 0.55)))}ms`);
        box.classList.add('teasing'); cards.forEach((el) => el.classList.toggle('hl', Number(el.dataset.ch) === i));
        if (window.SFX) SFX.play('tap', g < 160 ? 0.4 : 0.6);
      };
      seq.forEach(([tt, i, g]) => at(tt, () => { if (!done) hl(i, g); }));
      if (fake) { const r = card(rival); at(t + 200, () => { if (!done && r) r.classList.add('rise'); }); } // the wrong one rises and stays up… then the right one wins in one go
    }
    at(REVEAL_MS, reveal);
  }

  function moveHTML(cls, label, m) {
    if (!m) return `<div class="mv ${cls}"><div class="k">${label}</div><div class="nm">&nbsp;</div><div class="empty">${cls === 'w' ? 'Chưa ai ăn được điểm này' : 'Mọi người bảo toàn điểm số'}</div></div>`;
    const digits = Math.max(String(m.before).length, String(m.after).length, 3);
    const reels = Array.from({ length: digits }, () => '<div class="reel"><div class="strip"></div></div>').join('');
    return `<div class="mv ${cls}" data-mv='${JSON.stringify({ b: m.before, a: m.after, n: digits })}'>
      <div class="k gt">${label}</div><div class="nm" style="font-size:${m.name.length > 16 ? 40 : m.name.length > 11 ? 52 : 68}px">${esc(m.name)}</div>
      <div class="slotwrap"><div class="slot" data-chase="${cls === 'w' ? 'gold' : 'red'} in">${m.allIn ? '<div class="allin">ALL-IN</div>' : ''}${reels}</div></div>
      <div class="delta gt">${m.delta > 0 ? '+' : '−'}${Math.abs(m.delta)}</div></div>`;
  }

  function rollSlots() {
    // sound: high scorer's reel = jackpot, biggest loser's reel = bonus
    if (window.SFX) { if ($('.mv.w[data-mv]')) SFX.play('spinHigh', 0.9); if ($('.mv.d[data-mv]')) later(() => SFX.play('spinLow', 0.65), 250); }
    scene.querySelectorAll('[data-mv]').forEach((mv, mi) => {
      const d = JSON.parse(mv.dataset.mv);
      const from = String(d.b).padStart(d.n, '0'); const to = String(d.a).padStart(d.n, '0');
      mv.querySelectorAll('.strip').forEach((st, i) => {
        const f = Number(from[i]); const t = Number(to[i]);
        const seq = [];
        for (let k = 0; k <= (2 + i) * 10 + ((t - f + 10) % 10); k++) seq.push((f + k) % 10);
        st.innerHTML = seq.map((x) => `<div>${x}</div>`).join('');
        st.style.transition = 'none'; st.style.transform = 'translateY(0)';
        requestAnimationFrame(() => requestAnimationFrame(() => {
          st.style.transition = `transform ${1.6 + i * 0.45 + mi * 0.3}s cubic-bezier(.15,.85,.25,1)`;
          st.style.transform = `translateY(-${(seq.length - 1) * 150}px)`;
        }));
      });
      const lead = to.length - String(d.a).length; // leading zeros look dimmer, like the ref
      later(() => { mv.querySelectorAll('.reel').forEach((r, i) => r.classList.toggle('lz', i < lead)); }, 1700 + d.n * 450 + mi * 300);
      later(() => { const de = mv.querySelector('.delta'); if (de) de.classList.add('show'); }, 1800 + d.n * 450 + mi * 300);
    });
  }

  // 3rd flips up then drifts right (lower), 2nd flips up then drifts left (higher), 1st shows "?" until revealed
  const POS = { 1: [800, 160], 2: [450, 215], 3: [1150, 275] };
  function revealPodium(champion) {
    const w = (n) => scene.querySelector(`[data-w="${n}"]`);
    const place = (n) => { const el = w(n); if (el) { el.style.left = `${POS[n][0]}px`; el.style.top = `${POS[n][1]}px`; } };
    if (champion) {
      [1, 2, 3].forEach((n) => { const el = w(n); if (el) { el.style.transition = 'none'; place(n); el.classList.add('in'); } });
      later(spinChampion, 120);
      return;
    }
    let rankS = null;
    const step = (n, t) => {
      later(() => { const el = w(n); if (el) { el.classList.add('in'); if (window.SFX) { if (rankS) rankS.stop(500); rankS = SFX.play('rank', 0.8, { duck: 0.3 }); } } }, t);
      if (n !== 1) later(() => place(n), t + 1300);
    };
    step(3, 300); step(2, 2900);
    later(() => { const el = w(1); if (el) el.classList.add('in'); }, 5500); // the champion card just appears on its "?" side, no flip
  }
  // winners -> first: same scene, just spin the champion card (no rebuild, no jump)
  function spinChampion() {
    const c1 = scene.querySelector('[data-w="1"]'); if (!c1 || c1.classList.contains('spin')) return;
    [2, 3].forEach((n) => { const el = scene.querySelector(`[data-w="${n}"]`); if (el) { el.classList.add('in'); el.style.left = `${POS[n][0]}px`; el.style.top = `${POS[n][1]}px`; } });
    c1.classList.add('in'); c1.classList.add('spin'); // peek: only the left edge/corner lifts, twice
    if (window.SFX) { SFX.duck(0.35, 6); later(() => SFX.play('card', 0.9), 40); later(() => SFX.play('card', 0.9), 1200); later(() => SFX.play('card', 1), 2950); later(() => SFX.play('card', 0.8), 3500); }
    later(() => c1.classList.add('real'), 2900); // the same card lifts from that corner and turns over, left to right
    later(() => { c1.classList.add('shown'); const g = $('[data-wglow]'); if (g) g.classList.add('on'); if (window.SFX) SFX.play('fanfare', 0.9, { duck: 0.25 }); }, 4400); // lands with a small jolt
  }

  // ---------- names around the invitation (no overlaps) ----------
  let placed = []; let shownNames = new Set();
  const SIZES = [12, 13, 14, 14, 15, 16, 17, 19, 21];
  function forbidden() {
    const out = [];
    const toStage = (r) => { const s = stage.getBoundingClientRect(); return { x: (r.left - s.left) / scale, y: (r.top - s.top) / scale, w: r.width / scale, h: r.height / scale }; };
    const box = $('[data-box]'); if (box) { const b = toStage(box.getBoundingClientRect()); out.push({ x: b.x - 18, y: b.y - 18, w: b.w + 36, h: b.h + 36 }); }
    scene.querySelectorAll('[data-ico] img').forEach((img) => { const b = toStage(img.getBoundingClientRect()); out.push({ x: b.x - 10, y: b.y - 10, w: b.w + 20, h: b.h + 20 }); });
    return out;
  }
  const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  let blockedCache = null;
  function placeName(name, boxEl, fsTry) {
    const el = document.createElement('div'); el.className = 'n'; el.textContent = name;
    const fs = fsTry || SIZES[Math.floor(Math.random() * SIZES.length)];
    el.style.fontSize = `${fs}px`; el.style.visibility = 'hidden';
    boxEl.appendChild(el);
    const w = el.offsetWidth + 10; const hh = el.offsetHeight + 6;
    const blocked = blockedCache || (blockedCache = forbidden());
    // allowed zone: below the game title, above the "ĐÃ VÀO" counter, around the invitation
    const X0 = 40; const X1 = 1560; const Y0 = 100; const Y1 = 760;
    for (let t = 0; t < 400; t++) {
      const x = X0 + Math.random() * (X1 - X0 - w); const y = Y0 + Math.random() * (Y1 - Y0 - hh);
      const r = { x, y, w, h: hh };
      if (blocked.some((b) => hit(r, b)) || placed.some((p) => hit(r, p.r))) continue;
      el.style.left = `${x + 7}px`; el.style.top = `${y + 5}px`; el.style.visibility = '';
      el.style.setProperty('--d', `${9 + Math.random() * 8}s`); el.style.animationDelay = `0s, ${-Math.random() * 8}s`;
      placed.push({ name, r, el });
      return true;
    }
    el.remove();
    if (fs > 11) return placeName(name, boxEl, Math.max(11, fs - 3)); // crowded: try smaller
    return false;
  }

  // ---------- live updates ----------
  function update() {
    const ph = S.phase;
    if (ph === 'ready' || ph === 'lobby') {
      const s = $('[data-seated]'); if (s) s.textContent = S.seated;
      const b = $('[data-bar]'); if (b) b.style.width = `${Math.min(100, (S.seated / S.config.maxPlayers) * 100)}%`;
      const box = $('[data-names]');
      if (box) {
        const want = new Set(S.names || []);
        placed = placed.filter((p) => { if (!want.has(p.name)) { p.el.remove(); return false; } return true; });
        const doPlace = () => (S.names || []).forEach((n) => { if (!shownNames.has(n)) { shownNames.add(n); placeName(n, box); } });
        // wait until the icons have their size before placing
        if (scene.querySelector('[data-ico] img') && ![...scene.querySelectorAll('[data-ico] img')].every((i) => i.complete)) later(doPlace, 400); else later(doPlace, 60);
      }
    }
    if (ph === 'bet') { const n = $('[data-num]'); if (n) n.textContent = `${S.betsLocked}/${S.roundPlayers}`; }
    if (ph === 'lastcall') {
      const w = $('[data-wait]'); if (w) w.textContent = Math.max(0, S.roundPlayers - S.betsLocked);
    }
    if (ph === 'first') spinChampion();
    if (ph === 'answering') {
      const n = $('[data-locked]'); if (n) n.textContent = S.answersLocked; const o = $('[data-of]'); if (o) o.textContent = `/${S.roundPlayers}`;
      tick();
    }
  }

  let tickT = null;
  function tick() {
    clearTimeout(tickT);
    if (!S || S.phase !== 'answering') return;
    const pre = S.readyAt - now();
    const ready = $('[data-ready]'); const ch = $('[data-choices]'); const tm = $('[data-timer]');

    if (tm) tm.classList.toggle('hidden', pre > 0);
    if (S.timerEnd && tm) {
      const total = S.config.answerSeconds * 1000; const left = S.timerEnd - now();
      const secs = Math.max(0, Math.ceil(Math.min(left, total) / 1000));
      const te = $('[data-t]');
      if (secs === 0 && !te.dataset.bell) { te.dataset.bell = '1'; te.innerHTML = '<svg class="bell" viewBox="0 0 24 24"><defs><linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8a400"/><stop offset="1" stop-color="#e8202a"/></linearGradient></defs><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z M10 20.5a2 2 0 0 0 4 0" fill="none" stroke="url(#bg1)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>'; }
      else if (secs > 0) { te.textContent = secs; delete te.dataset.bell; }
      $('[data-cover]').style.setProperty('--p', `${(1 - Math.max(0, Math.min(1, left / total))) * 100}%`);
      tm.classList.toggle('low', secs <= 5 && secs > 0);
      if (left > 0) { tickT = setTimeout(tick, 200); return; }
    }
    if (pre > 0) tickT = setTimeout(tick, Math.min(200, pre + 10));
  }
})();

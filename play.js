/* Player phone */
(() => {
  const app = document.getElementById('app');
  const wm = document.getElementById('wm');
  const frame = document.getElementById('frame');
  const L = 'ABCD';
  const params = new URLSearchParams(location.search);
  let S = null; let skew = 0; let view = ''; let token = localStorage.getItem('uq_token'); let joined = false;
  let code = (params.get('code') || localStorage.getItem('uq_code') || '').toUpperCase();
  let localBet = null; let saving = false; let betTimer = null;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString('vi-VN');
  const now = () => Date.now() + skew;

  const socket = io({ transports: ['websocket', 'polling'] });
  socket.on('connect', () => { if (token && code) join(code, null, true); else if (!joined) codeScreen(); });
  socket.on('state', (st) => { skew = st.now - Date.now(); S = st; joined = true; render(); });
  socket.on('kicked', () => { localStorage.removeItem('uq_token'); token = null; joined = false; S = null; codeScreen(); showErr('Tên của bạn đã được xóa khỏi phòng. Bạn có thể tham gia lại bằng tên khác.'); });

  // ---------- join ----------
  let depts = [];
  function join(c, name, silent, dept) {
    socket.emit('player:join', { code: c, name, token, dept }, (r) => {
      if (!r || !r.ok) {
        if (silent) { localStorage.removeItem('uq_token'); token = null; codeScreen(); if (r && r.error === 'ended') showErr('TRÒ CHƠI ĐÃ KẾT THÚC'); return; }
        return showErr(r && r.error === 'full' ? 'PHÒNG ĐÃ ĐỦ NGƯỜI' : r && r.error === 'ended' ? 'TRÒ CHƠI ĐÃ KẾT THÚC' : 'MÃ PHÒNG KHÔNG CHÍNH XÁC. VUI LÒNG THỬ LẠI.');
      }
      code = c; localStorage.setItem('uq_code', c);
      if (r.needName) { depts = r.departments || []; return nameScreen(); }
      token = r.token; localStorage.setItem('uq_token', token);
    });
  }
  function showErr(t) { const e = app.querySelector('.err'); if (e) e.textContent = t; const b = app.querySelector('#go'); if (b) b.disabled = false; }
  function setWm() { if (S) wm.innerHTML = `<span>${esc(S.config.brandTop)}</span><span>${esc(S.config.brandBottom)}</span>`; }

  function codeScreen() {
    view = 'code'; frame.classList.add('join');
    app.innerHTML = `<div class="center anim"><div class="title">VUI LÒNG NHẬP MÃ PHÒNG</div>
      <div style="width:100%;margin-top:22px"><input class="field" id="inp" placeholder="VD: SAO VANG" value="${esc(code)}" autocomplete="off" autocapitalize="characters"></div>
      <button class="gb gb-rim" id="go" style="margin-top:12px"><span class="rim"></span><span>THAM GIA</span></button><div class="err"></div></div>`;
    const inp = app.querySelector('#inp');
    const go = () => { const v = inp.value.trim().toUpperCase(); if (!v) return; app.querySelector('#go').disabled = true; join(v, null, false); };
    app.querySelector('#go').onclick = go; inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
  }
  function nameScreen() {
    view = 'name'; frame.classList.add('join');
    app.innerHTML = `<div class="center anim"><div class="title">TÊN CỦA BẠN LÀ GÌ?</div><div class="small">Tên này sẽ hiển thị trên màn hình lớn.</div>
      <div style="width:100%;margin-top:22px"><input class="field" id="inp" maxlength="24" placeholder="NHẬP TÊN CỦA BẠN" autocomplete="off"></div>
      <div style="width:100%;margin-top:12px">${depts.length ? `<select class="field sel" id="dep"><option value="">CHỌN PHÒNG BAN</option>${depts.map((d) => `<option>${esc(d)}</option>`).join('')}</select>` : '<input class="field" id="dep" maxlength="40" placeholder="CHỌN PHÒNG BAN" autocomplete="off">'}</div>
      <button class="gb gb-rim" id="go" style="margin-top:14px"><span class="rim"></span><span>XÁC NHẬN</span></button><div class="err"></div></div>`;
    const inp = app.querySelector('#inp'); inp.focus();
    const go = () => { const v = inp.value.trim(); const d = app.querySelector('#dep').value.trim(); if (!v) return showErr('VUI LÒNG NHẬP TÊN'); if (!d) return showErr('VUI LÒNG CHỌN PHÒNG BAN'); app.querySelector('#go').disabled = true; join(code, v, false, d); };
    app.querySelector('#go').onclick = go; inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
  }

  // ---------- views ----------
  const eyes = (sub) => `<div class="pc mid anim"><div class="big-t">Mời bạn theo dõi<br>màn hình lớn.</div>${sub ? `<div class="sub-t">${sub}</div>` : ''}</div>`;

  const overTime = () => !!S.timerEnd && now() > S.timerEnd;
  function keyFor() {
    const me = S.me; const ph = S.phase;
    if (['ready', 'lobby', 'intro', 'rules'].includes(ph)) return `wait:${ph}`;
    if (!me.inRound && ['bet', 'lastcall', 'question', 'answering', 'votes', 'answer', 'moves'].includes(ph)) return `sit:${S.qIndex}`;
    if (ph === 'bet' || ph === 'lastcall') return `bet:${S.qIndex}`;
    if (ph === 'answering') return `ans:${S.qIndex}:${me.choiceLocked}:${now() < S.readyAt}:${overTime()}`;
    if (ph === 'answer') return `answer:${S.qIndex}:${now() < S.revealAt}`;
    if (ph === 'votes') return `votes:${S.qIndex}`;
    return `${ph}:${S.qIndex}`;
  }

  function render() {
    if (!S || !S.me) return;
    setWm(); frame.classList.remove('join');
    const k = keyFor();
    if (k !== view) { view = k; build(); coin(); } else update();
    clearTimeout(revealT);
    if (S.phase === 'answer' && now() < S.revealAt) revealT = setTimeout(render, S.revealAt - now() + 60);
  }
  let revealT = null;
  // sound: coins when this player wins points (once per question); a click on every action button
  let coinQ = -1;
  function coin() {
    const r = S.me && S.me.result;
    if (!window.SFX || !r || !r.correct || r.delta <= 0 || coinQ === S.qIndex) return;
    if (!(S.phase === 'answer' && now() >= S.revealAt) && S.phase !== 'moves') return;
    coinQ = S.qIndex; SFX.play('coin', 0.9); setTimeout(() => SFX.play('coin', 0.7), 160);
  }
  document.addEventListener('pointerdown', (e) => { const b = e.target.closest('button, .gb'); if (b && !b.disabled && window.SFX) SFX.play('click', 0.7); }, true);

  function build() {
    const me = S.me; const ph = S.phase; const c = S.config;
    let h = '';
    if (view.startsWith('wait:')) h = ph === 'lobby' || ph === 'ready' ? eyes(`Xin chào <b>${esc(me.name)}</b>! Bạn đã vào phòng.<br>Trò chơi sẽ bắt đầu trong ít phút nữa.`) : eyes('');
    else if (view.startsWith('sit:')) h = me.points <= 0 && me.total ? eyes('Bạn đã hết điểm 😢.<br>Hãy tiếp tục cổ vũ mọi người nhé!') : eyes('Bạn sẽ bắt đầu tham gia từ câu tiếp theo.');
    else if (view.startsWith('bet:')) { localBet = S.me.bet; h = betHTML(); }
    else if (ph === 'question') h = `<div class="pc mid anim"><div class="kick">Đã bet và không hối hận</div><div class="closed-n">${fmt(me.bet)}</div><div class="kick" style="margin-bottom:22px">ĐIỂM BET CỦA BẠN</div>
        <div class="pv"><div><span class="dot g"></span>Nếu đúng: bạn sẽ có <b>${fmt(me.points + me.bet)}</b> điểm</div><div><span class="dot r"></span>Nếu sai: bạn còn <b>${fmt(Math.max(0, me.points - me.bet))}</b> điểm</div></div>
        <div class="sub-t">Mời bạn theo dõi câu hỏi trên màn hình lớn.</div></div>`;
    else if (ph === 'answering') h = answerHTML();
    else if (ph === 'votes') {
      h = me.choiceLocked ? `<div class="pc mid anim"><div class="kick">BẠN ĐÃ CHỐT</div><div class="res-a" style="margin:14px 0 6px;font-size:18px">${L[me.choice]}: ${esc(S.q.choices[me.choice])}</div><div class="sub-t">Bạn đã bet ${fmt(me.bet)} điểm. Mời bạn theo dõi màn hình lớn.</div></div>`
        : `<div class="pc mid anim"><div class="big-t">BẠN CHƯA TRẢ LỜI<br>CÂU NÀY</div><div class="sub-t">Mời bạn theo dõi đáp án trên màn hình lớn.</div></div>`;
    } else if (ph === 'answer' && now() < S.revealAt) h = suspenseHTML();
    else if (ph === 'answer' || ph === 'moves') h = resultHTML();
    else if (ph === 'scores') h = standingHTML();
    else if (['wrap', 'winners', 'first'].includes(ph)) h = eyes('Kết quả chung cuộc đang hiển thị trên màn hình lớn.');
    else if (ph === 'end') h = `<div class="pc mid anim"><div class="big-t">Cảm ơn bạn<br>đã tham gia!</div>${me.rank ? `<div class="kick" style="margin-top:30px">KẾT QUẢ CỦA BẠN</div>${myRow(me)}` : ''}</div>`;
    app.innerHTML = h;
    bindBet(); bindAnswer(); tick();
  }

  // ----- bet -----
  function minBet() { return Math.min(S.config.minBet, S.me.points); }
  function betHTML() {
    const me = S.me;
    if (me.points <= 0) return eyes('Bạn đã hết điểm 😢.<br>Hãy tiếp tục cổ vũ mọi người nhé!');
    const half = Math.max(minBet(), Math.round(me.points / 2 / S.config.betStep) * S.config.betStep);
    return `<div class="pc anim">
      <div class="ptsPill"><span>ĐIỂM CỦA BẠN:</span><b>${fmt(me.points)}</b></div>
      <div class="bet-title">${S.phase === 'lastcall' ? 'Cơ hội cuối để bet!' : 'Hãy chọn mức bet.<small>Nếu tự tin với câu trả lời thì bet cao lên nhé!</small>'}</div>
      <div class="bcard ${me.betLocked ? 'locked' : ''}" id="bcard">
        <div class="top"><span id="blab">${me.betLocked ? 'Đã chốt và không hối hận' : 'MỨC BET'}</span><span class="sv" id="sv">✓ Đã lưu</span></div>
        <div class="amt"><button class="gb gb-clear rnd" id="minus">−</button><span class="n" id="bn">${fmt(localBet)}</span><button class="gb gb-clear rnd" id="plus">+</button></div>
        <div class="pv"><div><span class="dot g"></span>Nếu đúng: bạn sẽ có <b id="pr">${fmt(me.points + localBet)}</b> điểm</div><div><span class="dot r"></span>Nếu sai: bạn còn <b id="pw">${fmt(Math.max(0, me.points - localBet))}</b> điểm</div></div>
        <input type="range" class="slider" id="sl" min="${minBet()}" max="${me.points}" step="${S.config.betStep}" value="${localBet}">
        <div class="chips"><button class="gb gb-clear chip" data-v="${minBet()}">TỐI THIỂU<b>${fmt(minBet())}</b></button><button class="gb gb-clear chip" data-v="${half}">MỘT NỬA<b>${fmt(half)}</b></button><button class="gb gb-clear chip" data-v="${me.points}">TẤT TAY LUÔN<b>${fmt(me.points)}</b></button></div>
      </div>
      <div class="lockbar"><button class="gb gb-red ${me.betLocked ? 'is-locked' : ''}" id="lock"><span>${me.betLocked ? '🔓 MỞ KHÓA' : '🔒 KHÓA BET'}</span></button></div>
    </div>`;
  }
  function setBet(v, send = true) {
    const me = S.me;
    v = Math.max(minBet(), Math.min(me.points, Math.round(v)));
    localBet = v;
    const $ = (id) => app.querySelector(id);
    if ($('#bn')) $('#bn').textContent = fmt(v);
    if ($('#pr')) $('#pr').textContent = fmt(me.points + v);
    if ($('#pw')) $('#pw').textContent = fmt(Math.max(0, me.points - v));
    const sl = $('#sl'); if (sl) { sl.value = v; sl.style.setProperty('--p', `${((v - minBet()) / Math.max(1, me.points - minBet())) * 100}%`); }
    if (send) {
      saving = true; const sv = $('#sv'); if (sv) { sv.textContent = 'Đang lưu…'; sv.classList.add('ing'); }
      clearTimeout(betTimer); betTimer = setTimeout(() => socket.emit('player:bet', { amount: v }), 250);
    }
  }
  function bindBet() {
    const sl = app.querySelector('#sl'); if (!sl) return;
    setBet(localBet, false);
    sl.oninput = () => setBet(Number(sl.value));
    app.querySelector('#minus').onclick = () => setBet(localBet - S.config.betStep);
    app.querySelector('#plus').onclick = () => setBet(localBet + S.config.betStep);
    app.querySelectorAll('.chip').forEach((b) => { b.onclick = () => setBet(Number(b.dataset.v)); });
    app.querySelector('#lock').onclick = () => {
      clearTimeout(betTimer);
      socket.emit('player:bet', { amount: localBet, lock: !S.me.betLocked });
    };
  }

  // ----- answer -----
  function answerHTML() {
    const me = S.me; const q = S.q;
    const pre = now() < S.readyAt; const over = overTime();
    if (over && !me.choiceLocked) return `<div class="pc mid anim"><div class="big-t">ĐÃ HẾT GIỜ!</div><div class="sub-t">Bạn chưa chốt đáp án trong thời gian quy định.</div></div>`;
    const list = (q.choices || []).map((t, i) => `<button class="gb gb-ans ${L[i]} ${me.choice === i ? 'is-selected' : me.choice !== null && me.choice !== undefined ? 'is-dim' : ''}" data-c="${i}" ${me.choiceLocked ? 'disabled' : ''}><span class="lt">${L[i]}</span><span>${esc(t)}</span></button>`).join('');
    return `<div class="pc anim" style="position:relative">
      ${pre ? '<div class="ready-ov">CHUẨN BỊ<br>TRẢ LỜI!</div>' : ''}
      <div class="ifline"><span><span class="dot g"></span>${fmt(me.points + me.bet)} ĐIỂM NẾU ĐÚNG</span><span><span class="dot r"></span>${fmt(Math.max(0, me.points - me.bet))} ĐIỂM NẾU SAI</span></div>
      <div class="${pre ? 'blur' : ''}"><div class="alist">${list}</div>
      <div style="margin-top:18px"><button class="gb gb-white" id="lockin" ${pre || me.choice === null || me.choice === undefined || me.choiceLocked ? 'disabled' : ''}><span>${me.choiceLocked ? '🔒 ĐÃ CHỐT' : 'CHỐT ĐÁP ÁN'}</span></button></div></div>
      ${S.timerEnd ? '<div class="ptimer"><span data-pt></span></div>' : ''}</div>`;
  }
  function bindAnswer() {
    app.querySelectorAll('[data-c]').forEach((b) => {
      b.onclick = () => {
        if (S.me.choiceLocked) return;
        const c = Number(b.dataset.c);
        S.me.choice = c; // optimistic
        app.querySelectorAll('[data-c]').forEach((x) => { x.classList.toggle('is-selected', x === b); x.classList.toggle('is-dim', x !== b); });
        const li = app.querySelector('#lockin'); if (li && now() >= S.readyAt) li.disabled = false;
        socket.emit('player:choice', { choice: c });
      };
    });
    const li = app.querySelector('#lockin');
    if (li) li.onclick = () => { if (S.me.choice === null || S.me.choice === undefined) return; socket.emit('player:choice', { choice: S.me.choice, lock: true }); };
  }

  // ----- result & standing -----
  // big number that fills the width whatever the number of digits
  const bigN = (txt, cls) => { const n = String(txt).length; const fs = Math.min(150, Math.floor(300 / (n * 0.74))); return `<div class="res-n ${cls}" style="font-size:${fs}px">${txt}</div>`; };
  const total = (lbl, unit = '') => `<div class="tot"><span>${lbl}</span><b>${fmt(S.me.points)}${unit ? `<small>${unit}</small>` : ''}</b></div>`;
  function suspenseHTML() {
    const me = S.me;
    const mine = me.choiceLocked && me.choice !== null && me.choice !== undefined ? `<div class="res-a">Bạn đã chọn ${L[me.choice]}: ${esc(S.q.choices[me.choice])}</div>` : '';
    return `<div class="pc mid anim"><div class="big-t">ĐÁP ÁN CHÍNH XÁC<br>LÀ GÌ?</div><div class="sus"><i></i><i></i><i></i></div>${mine}<div class="sub-t">Mời bạn theo dõi màn hình lớn.</div></div>`;
  }
  function resultHTML() {
    const r = S.me.result;
    if (!r) return eyes('');
    if (r.noRight) return `<div class="pc mid anim"><div class="res-k">KHÔNG CÓ<br>ĐÁP ÁN ĐÚNG</div>${bigN('+0', 'z')}${total('BẠN GIỮ NGUYÊN', ' ĐIỂM')}</div>`;
    if (r.correct) return `<div class="pc mid anim"><div class="res-k">CHÍNH XÁC!</div>${bigN(`+${fmt(r.delta)}`, 'g')}<div class="res-a">${esc(S.correctLabel)}</div>${total('BẠN ĐANG CÓ')}</div>`;
    if (!r.answered) return `<div class="pc mid anim"><div class="res-k">BẠN CHƯA<br>TRẢ LỜI</div>${bigN(`−${fmt(-r.delta)}`, 'r')}<div class="res-a">Đáp án đúng: ${esc(S.correctLabel)}</div>${total('BẠN CÒN')}</div>`;
    return `<div class="pc mid anim"><div class="res-k">CHƯA CHÍNH XÁC!</div>${bigN(`−${fmt(-r.delta)}`, 'r')}<div class="res-a">Đáp án đúng: ${esc(S.correctLabel)}</div>${total('BẠN CÒN')}</div>`;
  }
  const myRow = (me) => `<div class="myrow"><span class="rk">#${me.rank}</span><span class="nm">${esc(me.name)}</span><span class="pt">${fmt(me.points)}</span></div>`;
  function standingHTML() {
    const me = S.me; const r = me.result;
    const d = r ? r.delta : 0;
    let msg = 'Bạn vẫn giữ nguyên thứ hạng.';
    if (S.questionNo <= 1 || !me.prevRank) msg = 'Bạn đã tham gia!';
    else if (me.prevRank > me.rank) msg = `Bạn tăng ${me.prevRank - me.rank} hạng!`;
    else if (me.prevRank < me.rank) msg = `Bạn giảm ${me.rank - me.prevRank} hạng.`;
    return `<div class="pc mid anim"><div class="kick">CÂU NÀY</div>${bigN(`${d > 0 ? '+' : d < 0 ? '−' : '±'}${fmt(Math.abs(d))}`, d > 0 ? 'g' : d < 0 ? 'r' : 'z')}
      <div class="big-t" style="font-size:26px">${msg}</div>
      ${me.rank ? myRow(me) : ''}</div>`;
  }

  // ----- live updates -----
  function update() {
    if (view.startsWith('bet:')) {
      const me = S.me; const card = app.querySelector('#bcard'); if (!card) return;
      card.classList.toggle('locked', me.betLocked);
      app.querySelector('#blab').textContent = me.betLocked ? 'Đã chốt và không hối hận' : 'MỨC BET';
      const lk = app.querySelector('#lock'); lk.classList.toggle('is-locked', me.betLocked); lk.querySelector('span').textContent = me.betLocked ? '🔓 MỞ KHÓA' : '🔒 KHÓA BET';
      const bt = app.querySelector('.bet-title'); if (bt) bt.innerHTML = S.phase === 'lastcall' ? 'Cơ hội cuối để bet!' : 'Hãy chọn mức bet.<small>Nếu tự tin với câu trả lời thì bet cao lên nhé!</small>';
      if (!betTimer || me.bet === localBet) { const sv = app.querySelector('#sv'); if (sv && me.bet === localBet) { sv.textContent = '✓ Đã lưu'; sv.classList.remove('ing'); saving = false; } }
      if (me.betLocked && me.bet !== localBet) setBet(me.bet, false);
    }
  }

  let tt = null;
  function tick() {
    clearTimeout(tt);
    if (!S || S.phase !== 'answering') return;
    const k = keyFor(); if (k !== view) { view = k; build(); return; }
    const el = app.querySelector('[data-pt]');
    const left = Math.ceil((S.timerEnd - now()) / 1000);
    if (el) el.textContent = now() < S.readyAt ? '' : left > 0 ? `CÒN ${Math.min(left, S.config.answerSeconds)} GIÂY` : 'HẾT GIỜ';
    if (now() < S.readyAt || S.timerEnd) tt = setTimeout(tick, 250);
  }
})();

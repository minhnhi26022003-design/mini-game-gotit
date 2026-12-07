/* Question editor (/editor): questions, answers, photos and a few game settings. Saved on the server through socket.io. */
(() => {
  const app = document.getElementById('app');
  const L = 'ABCD';
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const socket = io({ transports: ['websocket', 'polling'] });
  let code = localStorage.getItem('uq_host') || '';
  let Q = []; let CFG = null; let info = {}; let dirty = false; let bad = {}; let busy = false; let menuOpen = false;
  const QMAX = 90; const CMAX = 28;

  // letter tiles like the reference: A triangle, B diamond, C circle, D square (brand colours)
  const SHAPE = [
    '<path d="M15 3.5 27 25.5H3Z" fill="#e8202a" stroke="#ff8a8a" stroke-width="1.2" stroke-linejoin="round"/>',
    '<path d="M15 2.5 27.5 15 15 27.5 2.5 15Z" fill="#1f8ae8" stroke="#8fd0ff" stroke-width="1.2" stroke-linejoin="round"/>',
    '<circle cx="15" cy="15" r="12" fill="#f0b000" stroke="#ffe066" stroke-width="1.2"/>',
    '<rect x="4" y="4" width="22" height="22" rx="4" fill="#a000e8" stroke="#e08aff" stroke-width="1.2"/>',
  ];
  const tile = (i) => `<svg viewBox="0 0 30 30">${SHAPE[i]}<text x="15" y="${i === 0 ? 21.5 : 19}" text-anchor="middle" font-size="10" font-weight="800" fill="#fff" font-family="Unbounded, Arial">${L[i]}</text></svg>`;
  const CHECK = '<svg viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.6 9.6 3.6" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const IC_PHOTO = '<svg viewBox="0 0 16 16" fill="none" stroke="#f8a400" stroke-width="1.4"><rect x="2" y="3" width="12" height="10" rx="1.5"/><circle cx="6" cy="7" r="1.3"/><path d="M3 12l3.5-3 2.5 2 2-1.5L13.5 12"/></svg>';
  const IC_Q = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="8"/><path d="M7.8 7.6a2.3 2.3 0 1 1 3.3 2.1c-.7.4-1.1.9-1.1 1.7M10 14.2v.1" stroke-linecap="round"/></svg>';

  // ---------- login ----------
  socket.on('connect', () => { if (code) load(true); else login(); });
  function login(err = '') {
    app.innerHTML = `<div class="login"><div class="box"><h1>Soạn câu hỏi</h1><p>Nhập mã người dẫn (HOST_CODE) để chỉnh câu hỏi và đáp án.</p>
      <input class="inp" id="code" placeholder="MÃ 6 KÝ TỰ" autocomplete="off" autocapitalize="characters" value="${esc(code)}">
      <button class="save" id="go">VÀO SOẠN</button><div class="e">${esc(err)}</div></div></div>`;
    const inp = document.getElementById('code'); inp.focus();
    const go = () => { code = inp.value.trim(); if (code) load(false); };
    document.getElementById('go').onclick = go; inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
  }
  function load(silent) {
    socket.emit('editor:load', { code }, (r) => {
      if (!r || !r.ok) { localStorage.removeItem('uq_host'); return login(silent ? '' : 'Mã chưa đúng'); }
      localStorage.setItem('uq_host', code);
      Q = (r.questions || []).map(norm); CFG = r.config; info = { phase: r.phase, canApply: r.canApply, persistent: r.persistent };
      if (!Q.length) Q.push(blank());
      dirty = false; bad = {}; render();
    });
  }
  const norm = (q) => ({ topic: q.topic || '', question: q.question || '', choices: (q.choices && q.choices.length ? q.choices : ['', '']).slice(0, 4).map(String), answer: Number.isInteger(q.answer) ? q.answer : -1, photos: (q.photos || []).slice(0, 5) });
  const blank = () => ({ topic: '', question: '', choices: ['', '', '', ''], answer: -1, photos: [] });

  // ---------- render ----------
  function render() {
    const keep = window.scrollY;
    app.innerHTML = `
      <div class="bar"><div class="in">
        <div class="brand">${esc('ALL IN PARTY')}<small>SOẠN CÂU HỎI · ${Q.length} CÂU</small></div>
        <div class="sp"></div>
        <div class="status" id="status"></div>
        <div class="more"><button class="tbtn" id="more">•••</button>${menuOpen ? `<div class="menu">
          <button data-m="export">Tải file câu hỏi (.json)</button><button data-m="import">Nhập từ file .json…</button>
          <button data-m="host">Mở điều khiển người dẫn</button><button data-m="screen">Mở màn hình lớn</button><button data-m="logout">Đăng xuất</button></div>` : ''}</div>
        <button class="save" id="save">LƯU</button>
      </div></div>
      <div class="wrap">
        ${info.canApply ? '<div class="note info">Game chưa bắt đầu: bấm LƯU là màn hình lớn và điện thoại dùng ngay bộ câu hỏi mới.</div>'
          : `<div class="note">Game đang chơi (${esc(info.phase)}). Bấm LƯU vẫn lưu lại, nhưng chỉ áp dụng khi người dẫn chọn "Chơi lại từ đầu…".</div>`}
        ${info.persistent ? '' : '<div class="note">Máy chủ chưa gắn ổ đĩa bền (STATE_DIR): câu hỏi và ảnh sửa ở đây có thể mất khi máy chủ khởi động lại hoặc deploy lại. Nhớ "Tải file câu hỏi (.json)" để giữ bản sao.</div>'}
        ${Q.map(card).join('')}
        <button class="addq" id="addq">+ THÊM CÂU HỎI</button>
        ${settings()}
      </div>`;
    window.scrollTo(0, keep);
    bind(); status();
    app.querySelectorAll('textarea.auto').forEach(grow);
  }

  function card(q, i) {
    const err = bad[i];
    const n = q.question.length;
    return `<div class="card ${err ? 'bad' : ''}" data-q="${i}">
      <div class="ch"><span class="t">CÂU HỎI #${i + 1}</span>${err ? `<span class="err">⚠ ${esc(err)}</span>` : ''}
        <button class="ib" data-act="up" ${i === 0 ? 'disabled' : ''} title="Lên">▲</button><button class="ib" data-act="down" ${i === Q.length - 1 ? 'disabled' : ''} title="Xuống">▼</button>
        <button class="ib" data-act="dup" title="Nhân bản">⧉</button><button class="ib" data-act="del" title="Xóa">🗑</button></div>
      <div class="sec ctx">
        <div class="fr"><div class="lab">${IC_PHOTO}CHỦ ĐỀ</div><div><input class="inp ghost" data-f="topic" maxlength="40" placeholder="VD: Vũ trụ" value="${esc(q.topic)}"></div></div>
        <div class="fr"><div class="lab" style="padding-left:26px">ẢNH</div><div>
          <div class="photos">${q.photos.map((p, k) => `<div class="ph"><img src="${esc(p)}" alt=""><button data-delph="${k}" title="Xóa ảnh">✕</button></div>`).join('')}
          ${q.photos.length < 5 ? `<button class="add" data-addph>+ Thêm ảnh<small>tối đa 5</small></button>` : ''}</div>
          <div class="hint">Ảnh gợi ý hiện trên màn hình lớn lúc đặt cược (không bắt buộc).</div></div></div>
      </div>
      <div class="sec q">
        <div class="qrow"><span class="qi">${IC_Q}</span><div style="flex:1"><textarea class="inp ghost auto ${err && !q.question.trim() ? 'bad' : ''}" data-f="question" rows="1" maxlength="160" placeholder="Nhập câu hỏi…">${esc(q.question)}</textarea>
          <div class="cnt ${n > QMAX ? 'warn' : ''}" data-cnt="q">${n}/${QMAX} ký tự${n > QMAX ? ' · dài, chữ trên màn hình lớn sẽ nhỏ hơn' : ''}</div></div></div>
        <div class="cl"><span class="lab">LỰA CHỌN</span><small>Chạm vào chữ cái để đánh dấu đáp án đúng</small></div>
        ${q.choices.map((c, k) => `<div class="choice">
          <button class="let ${q.answer === k ? 'on' : ''}" data-ans="${k}" title="Đánh dấu ${L[k]} là đáp án đúng">${tile(k)}${q.answer === k ? `<span class="ok">${CHECK}</span>` : ''}</button>
          <input class="inp ${err && !c.trim() ? 'bad' : ''}" data-ch="${k}" maxlength="60" placeholder="Lựa chọn ${L[k]}" value="${esc(c)}">
          <button class="x" data-delc="${k}" ${q.choices.length <= 2 ? 'disabled' : ''} title="Xóa lựa chọn">✕</button></div>`).join('')}
        <div class="addc"><button data-addc ${q.choices.length >= 4 ? 'disabled' : ''}>+ Thêm lựa chọn</button><small>${q.choices.length >= 4 ? 'Tối đa 4 lựa chọn.' : 'Từ 2 đến 4 lựa chọn. Câu Đúng/Sai dùng 2.'}</small></div>
      </div></div>`;
  }

  function settings() {
    if (!CFG) return '';
    const f = (k, lbl, min, max) => `<div><label>${lbl}<input class="inp" type="number" data-cfg="${k}" min="${min}" max="${max}" value="${esc(CFG[k])}"></label></div>`;
    return `<div class="card set"><div class="ch"><span class="t">CÀI ĐẶT GAME</span></div><div class="sec">
      <div class="grid">${f('startPoints', 'ĐIỂM KHỞI ĐẦU', 10, 100000)}${f('minBet', 'CƯỢC TỐI THIỂU', 1, 100000)}${f('betStep', 'BƯỚC CƯỢC', 1, 1000)}
        ${f('answerSeconds', 'GIÂY TRẢ LỜI (0 = KHÔNG GIỚI HẠN)', 0, 300)}${f('maxPlayers', 'SỐ NGƯỜI TỐI ĐA', 1, 1000)}
        <div><label>ĐƠN VỊ TỔ CHỨC<input class="inp" data-cfg="presentedBy" maxlength="40" value="${esc(CFG.presentedBy)}"></label></div></div>
      <div class="wide"><label>PHÒNG BAN (MỖI DÒNG MỘT PHÒNG BAN – NGƯỜI CHƠI CHỌN KHI VÀO)</label><textarea class="inp" data-cfg="departments">${esc((CFG.departments || []).join('\n'))}</textarea></div>
    </div></div>`;
  }

  // ---------- events ----------
  const qOf = (el) => Number(el.closest('[data-q]').dataset.q);
  function touch() { dirty = true; status(); }
  function status(msg, cls) {
    const s = document.getElementById('status'); if (!s) return;
    s.className = `status ${cls || (dirty ? 'dirty' : 'ok')}`;
    s.textContent = msg || (dirty ? 'Có thay đổi chưa lưu' : 'Đã lưu');
    const b = document.getElementById('save'); if (b) b.disabled = busy || !dirty;
  }
  function grow(t) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; }

  function bind() {
    const $ = (id) => document.getElementById(id);
    $('save').onclick = save;
    $('more').onclick = (e) => { e.stopPropagation(); menuOpen = !menuOpen; render(); };
    $('addq').onclick = () => { Q.push(blank()); touch(); render(); window.scrollTo(0, document.body.scrollHeight); };
    app.querySelectorAll('[data-m]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); menuOpen = false; menu(b.dataset.m); render(); }; });
    app.querySelectorAll('[data-f]').forEach((el) => {
      el.oninput = () => {
        const i = qOf(el); Q[i][el.dataset.f] = el.value; touch();
        if (el.dataset.f === 'question') {
          grow(el); const n = el.value.length; const c = el.closest('.sec').querySelector('[data-cnt]');
          c.className = `cnt ${n > QMAX ? 'warn' : ''}`; c.textContent = `${n}/${QMAX} ký tự${n > QMAX ? ' · dài, chữ trên màn hình lớn sẽ nhỏ hơn' : ''}`;
        }
      };
    });
    app.querySelectorAll('[data-ch]').forEach((el) => { el.oninput = () => { Q[qOf(el)].choices[Number(el.dataset.ch)] = el.value; touch(); }; });
    app.querySelectorAll('[data-ans]').forEach((el) => { el.onclick = () => { Q[qOf(el)].answer = Number(el.dataset.ans); delete bad[qOf(el)]; touch(); render(); }; });
    app.querySelectorAll('[data-delc]').forEach((el) => {
      el.onclick = () => { const q = Q[qOf(el)]; const k = Number(el.dataset.delc); q.choices.splice(k, 1); if (q.answer === k) q.answer = -1; else if (q.answer > k) q.answer -= 1; touch(); render(); };
    });
    app.querySelectorAll('[data-addc]').forEach((el) => { el.onclick = () => { const q = Q[qOf(el)]; if (q.choices.length < 4) q.choices.push(''); touch(); render(); }; });
    app.querySelectorAll('[data-act]').forEach((el) => {
      el.onclick = () => {
        const i = qOf(el); const a = el.dataset.act;
        if (a === 'up' && i > 0) [Q[i - 1], Q[i]] = [Q[i], Q[i - 1]];
        if (a === 'down' && i < Q.length - 1) [Q[i + 1], Q[i]] = [Q[i], Q[i + 1]];
        if (a === 'dup') Q.splice(i + 1, 0, JSON.parse(JSON.stringify(Q[i])));
        if (a === 'del') { if (!confirm(`Xóa câu hỏi #${i + 1}?`)) return; Q.splice(i, 1); if (!Q.length) Q.push(blank()); }
        bad = {}; touch(); render();
      };
    });
    app.querySelectorAll('[data-delph]').forEach((el) => { el.onclick = () => { Q[qOf(el)].photos.splice(Number(el.dataset.delph), 1); touch(); render(); }; });
    app.querySelectorAll('[data-addph]').forEach((el) => { el.onclick = () => { pickFor = qOf(el); document.getElementById('pick').click(); }; });
    app.querySelectorAll('[data-cfg]').forEach((el) => {
      el.oninput = () => { const k = el.dataset.cfg; CFG[k] = k === 'departments' ? el.value.split('\n') : k === 'presentedBy' ? el.value : Number(el.value); touch(); };
    });
  }
  document.addEventListener('click', () => { if (menuOpen) { menuOpen = false; render(); } });
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (dirty) save(); } });
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- photos: shrink in the browser, then upload ----------
  let pickFor = -1;
  document.getElementById('pick').onchange = async (e) => {
    const files = [...e.target.files]; e.target.value = ''; const q = Q[pickFor]; if (!q) return;
    for (const f of files.slice(0, 5 - q.photos.length)) {
      status('Đang tải ảnh…', 'dirty');
      try {
        const data = await shrink(f, 1280);
        const r = await new Promise((res) => socket.emit('editor:photo', { code, data }, res));
        if (r && r.ok) q.photos.push(r.url); else toast('Ảnh quá lớn hoặc không đúng định dạng.', 'err');
      } catch (err) { toast('Không đọc được ảnh này.', 'err'); }
    }
    touch(); render();
  };
  function shrink(file, max) {
    return new Promise((res, rej) => {
      const img = new Image(); const url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = rej; img.src = url;
    });
  }

  // ---------- save / import / export ----------
  function save() {
    if (busy) return; busy = true; status('Đang lưu…', 'dirty');
    const payload = Q.map((q) => ({ topic: q.topic, question: q.question, choices: q.choices, answer: q.answer, photos: q.photos }));
    const cfg = CFG ? { ...CFG, departments: (CFG.departments || []).map((d) => String(d).trim()).filter(Boolean) } : null;
    socket.emit('editor:save', { code, questions: payload, config: cfg }, (r) => {
      busy = false;
      if (r && r.ok) { dirty = false; bad = {}; render(); toast(r.applied ? `Đã lưu ${r.count} câu. Màn hình lớn và điện thoại đã dùng bộ câu hỏi mới.` : `Đã lưu ${r.count} câu. Áp dụng khi chọn "Chơi lại từ đầu…".`, 'ok'); return; }
      if (r && r.error === 'auth') return login('Mã người dẫn đã đổi, nhập lại nhé');
      bad = {}; (r && r.errors || []).forEach((x) => { if (x.i >= 0 && !bad[x.i]) bad[x.i] = x.msg; });
      render(); status('Chưa lưu được', 'err');
      const first = app.querySelector('.card.bad'); if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast(`Chưa lưu được: ${(r && r.errors || []).length} chỗ cần sửa (khung đỏ).`, 'err');
    });
  }
  function menu(m) {
    if (m === 'export') {
      const blob = new Blob([JSON.stringify(Q.map((q) => ({ topic: q.topic, question: q.question, choices: q.choices, answer: q.answer, photos: q.photos })), null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'questions.json'; a.click();
    }
    if (m === 'import') document.getElementById('importFile').click();
    if (m === 'host') window.open('/host', '_blank');
    if (m === 'screen') window.open('/screen', '_blank');
    if (m === 'logout') { localStorage.removeItem('uq_host'); code = ''; login(); }
  }
  document.getElementById('importFile').onchange = (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try { const list = JSON.parse(rd.result); if (!Array.isArray(list)) throw new Error(); if (!confirm(`Thay toàn bộ bằng ${list.length} câu trong file?`)) return; Q = list.map(norm); bad = {}; touch(); render(); toast('Đã nhập. Kiểm tra rồi bấm LƯU.', 'ok'); }
      catch (err) { toast('File không đúng định dạng câu hỏi.', 'err'); }
    };
    rd.readAsText(f);
  };
  let tt = null;
  function toast(t, cls) {
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    const d = document.createElement('div'); d.className = `toast ${cls || ''}`; d.textContent = t; document.body.appendChild(d);
    clearTimeout(tt); tt = setTimeout(() => d.remove(), 4200);
  }
})();

/* Host remote: script + one big button per step */
(() => {
  const app = document.getElementById('app');
  const wm = document.getElementById('wm');
  const L = 'ABCD';
  const params = new URLSearchParams(location.search);
  const demo = params.has('demo');
  let S = null; let authed = false; let picker = false; let sheet = false; let skew = 0; let people = false;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const socket = io({ transports: ['websocket', 'polling'] });
  socket.on('connect', () => { const c = localStorage.getItem('uq_host'); if (c) auth(c, true); else if (!authed) login(); });
  socket.on('state', (st) => { skew = st.now - Date.now(); S = st; render(); });

  function auth(code, silent) {
    socket.emit('host:auth', { code }, (r) => {
      if (r && r.ok) { authed = true; localStorage.setItem('uq_host', code); }
      else { localStorage.removeItem('uq_host'); login(silent ? '' : 'MÃ KHÔNG CHÍNH XÁC. VUI LÒNG THỬ LẠI.'); }
    });
  }

  function login(err = '') {
    authed = false;
    app.innerHTML = `<div class="center">
      <div class="title">VUI LÒNG NHẬP MÃ NGƯỜI DẪN</div>
      <div style="width:100%;margin-top:22px"><input class="field" id="code" placeholder="MÃ GỒM 6 KÝ TỰ" autocomplete="off" autocapitalize="characters"></div>
      <button class="gb gb-rim" id="go" style="margin-top:12px"><span class="rim"></span><span>ĐĂNG NHẬP</span></button><div class="err">${esc(err)}</div></div>`;
    const inp = document.getElementById('code');
    const go = () => { if (inp.value.trim()) { app.querySelector('#go').disabled = true; auth(inp.value.trim()); } };
    document.getElementById('go').onclick = go;
    inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
  }

  const act = (type, value) => socket.emit('host:action', { type, value });

  // ----- script per step -----
  const P = (t) => `<p>${t}</p>`;
  const K = (t) => `<div class="k">${t}</div>`;
  const hl = (t) => `<span class="hl">${esc(t)}</span>`;
  const cr = (t) => `<span class="cr">→ ${t}</span>`;

  function label() {
    const q = `CÂU ${S.qIndex + 1}/${S.qTotal}`;
    return ({ ready: '', lobby: 'ĐANG CHỜ NGƯỜI CHƠI', intro: 'GIỚI THIỆU', rules: S.config.gameTitle, bet: `${q} · ĐANG CƯỢC`, lastcall: `${q} · CHỐT CƯỢC`, question: `${q} · CÂU HỎI`, answering: `${q} · ĐANG TRẢ LỜI`, votes: `${q} · LỰA CHỌN`, answer: `${q} · ĐÁP ÁN`, moves: `${q} · BIẾN ĐỘNG`, scores: `${q} · BẢNG ĐIỂM`, wrap: 'VINH DANH', winners: 'VINH DANH', first: 'VINH DANH', end: 'KẾT THÚC' })[S.phase] || '';
  }

  function nextLabel() {
    const n = S.qIndex + 2;
    return ({ ready: 'MỞ PHÒNG CHƠI', lobby: 'BẮT ĐẦU GIỚI THIỆU', intro: 'BẮT ĐẦU SỰ KIỆN', rules: 'BẮT ĐẦU CÂU 1', bet: 'CHỐT CƯỢC LẦN CUỐI', lastcall: 'KHÓA CƯỢC', question: 'HIỆN ĐÁP ÁN', answering: 'XEM TẤT CẢ LỰA CHỌN', votes: 'LOẠI ĐÁP ÁN SAI', answer: 'XEM BIẾN ĐỘNG LỚN', moves: S.isLast ? 'TỔNG KẾT' : 'XEM BẢNG ĐIỂM', scores: `BẮT ĐẦU CÂU ${n}`, wrap: 'CÔNG BỐ NGƯỜI THẮNG', winners: 'CÔNG BỐ GIẢI NHẤT', first: 'KẾT THÚC', end: '' })[S.phase];
  }

  function ansText(i) { const q = S.fullQ; if (i === -1) return 'Không có đáp án đúng'; return q ? `${L[i]}: ${q.choices[i]}` : ''; }

  function script() {
    const c = S.config; const q = S.fullQ || {}; const ph = S.phase;
    const playUrl = `${window.DEMO_HOST || location.host}/play`;
    const m = S.moves || {};
    const SAY = K('Nói theo gợi ý');
    switch (ph) {
      case 'lobby': return SAY + P('Tiếp theo là một trò chơi dành cho tất cả mọi người.') + P('Mọi người lấy điện thoại và quét mã QR trên màn hình để tham gia nhé!') + P(`Nếu không quét được mã QR, truy cập ${esc(playUrl)} và nhập mã phòng: ${hl(S.roomCode)}.`) + P('Nếu không có điện thoại, bạn có thể tham gia cùng người bên cạnh.')
        + K('TRONG LÚC CHỜ') + P('<em>(Có thể trò chuyện hoặc tương tác với khán giả trong lúc chờ.)</em>') + K('SẮP BẮT ĐẦU') + P('Có vẻ mọi người đã tham gia gần đủ rồi!') + P('Chúng ta cùng bắt đầu nhé!')
        + `<div class="st ${S.seated ? 'ok' : ''}"><i></i>${S.seated ? `Đã có ${S.seated} người tham gia.` : 'Chưa có người chơi tham gia.'}</div>`;
      case 'intro': return SAY + P(`Trò chơi hôm nay do ${hl(c.presentedBy)} mang đến.`) + P('Trước khi bắt đầu, chúng ta có một số điều cần thống nhất với nhau nhé') + P(`Khi MC hỏi “${hl('SẴN SÀNG ALL-IN CHƯA?')}”, mọi người hãy đáp thật lớn nhé!`) + P(`Cả hội trường cùng hô: ${hl('ALL-IN!')}`) + P(`Chúng ta thử một lần nhé!<br>SẴN SÀNG ALL-IN CHƯA?<br>${cr('ALL-IN!')}`);
      case 'rules': return SAY + P(`Cùng ALL-IN trong ${hl(c.gameTitle)}!`) + P(`Luật chơi rất đơn giản: ${hl('đặt bet điểm')} trước mỗi câu hỏi. Trả lời đúng, bạn được cộng điểm bet. Trả lời sai, bạn bị trừ số điểm đó.`) + P(`Mọi người đã sẵn sàng chưa?<br>${cr('SẴN SÀNG!')}`);
      case 'bet': {
        const status = `<div class="st ${S.betsLocked ? 'ok' : ''}"><i></i>${S.betsLocked}/${S.roundPlayers} người đã bet.</div>`;
        if (S.qIndex === 0) return SAY + P(`Chúng ta bắt đầu với ${hl('câu hỏi số 1')}!`) + P('Trước khi câu hỏi xuất hiện, mọi người hãy đặt bet trên điện thoại.') + P(`Mỗi người bắt đầu với ${hl(`${c.startPoints} điểm`)}. Mức bet tối thiểu là ${hl(`${c.minBet} điểm`)}.`) + P('Trả lời đúng sẽ được cộng số điểm đã bet. Trả lời sai sẽ bị trừ số điểm đó.') + P(`Chủ đề của câu hỏi này là ${hl(`“${q.topic}”`)}.`) + status;
        if (S.isLast) return SAY + P(`Đây là ${hl('câu hỏi cuối cùng')}!`) + P('Hãy đặt bet trên điện thoại trước khi câu hỏi xuất hiện.') + P(`Chủ đề câu hỏi: ${hl(`“${q.topic}”`)}.`) + status;
        return SAY + P(`Tiếp theo là ${hl(`câu ${S.qIndex + 1}`)}!`) + P('Hãy đặt bet trên điện thoại trước khi câu hỏi xuất hiện.') + P(`Chủ đề câu hỏi: ${hl(`“${q.topic}”`)}.`) + status;
      }
      case 'lastcall': return SAY + P('Đây là cơ hội cuối để mọi người bet!') + `<div class="st"><i></i>Còn ${Math.max(0, S.roundPlayers - S.betsLocked)} người chưa bet.</div>`;
      case 'question': return K('Đọc to') + P('Câu hỏi:') + `<div class="big">${esc(q.question)}</div>`;
      case 'answering': return SAY + P('Các phương án trả lời:') + P(q.choices.map((t, i) => `${L[i]}: ${esc(t)}`).join('<br>')) + P(c.answerSeconds > 0 ? `Mọi người có ${c.answerSeconds} giây để chọn và chốt đáp án.` : 'Hãy chọn đáp án của bạn!') + `<div class="st ok"><i></i>${S.timerEnd ? '<span data-left></span> · ' : ''}${S.answersLocked}/${S.roundPlayers} ĐÃ CHỐT</div>`;
      case 'votes': return SAY + P('Đây là lựa chọn của mọi người!') + P('<em>(Đọc tên đáp án được chọn nhiều nhất và đáp án có tổng điểm bet cao nhất.)</em>');
      case 'answer': {
        const got = m.correctCount;
        const line = S.answerIdx === -1 ? 'Câu hỏi này không có đáp án đúng. Mọi người giữ nguyên điểm!' : got === 0 ? 'Không có người chơi nào trả lời đúng câu này.' : got === m.total ? 'Tất cả người chơi đều trả lời đúng!' : `${got}/${m.total} người trả lời chính xác!`;
        return SAY + P('<em>(Màn hình lần lượt loại 2 đáp án sai ít người chọn nhất, sau đó chạy qua lại giữa 2 đáp án cuối khoảng 7 giây rồi công bố (có câu công bố ngay, không chạy). MC đọc theo nhịp màn hình hoặc bấm để công bố sớm.)</em>') + (S.answerIdx === -1 ? '' : P(`Đáp án chính xác là ${hl(ansText(S.answerIdx))}!`)) + P(line);
      }
      case 'moves': {
        let s = SAY + P('Cùng xem điểm số đã thay đổi như thế nào!');
        if (m.win) s += P(m.win.allIn ? `${hl(m.win.name)} đã ALL-IN và thắng ${m.win.delta} điểm!` : `${hl(m.win.name)} vừa thắng ${m.win.delta} điểm!`);
        if (m.drop) s += P(m.drop.allIn ? `${hl(m.drop.name)} đã ALL-IN và mất ${-m.drop.delta} điểm.` : `${hl(m.drop.name)} vừa mất ${-m.drop.delta} điểm.`);
        if (!m.win && !m.drop) s += P('Điểm số không thay đổi sau câu hỏi này.');
        return s + P(S.isLast ? 'Vậy là chúng ta đã hoàn thành câu hỏi cuối cùng!' : 'Cùng xem bảng xếp hạng nhé!');
      }
      case 'scores': return SAY + P('Ai đang dẫn đầu? Ai vừa tăng hạng? Cùng xem bảng xếp hạng nhé!') + P(`${S.qIndex + 2 === S.qTotal ? 'Mọi người đã sẵn sàng cho câu cuối chưa?' : `Mọi người đã sẵn sàng cho câu ${S.qIndex + 2} chưa?`}<br>${cr('SẴN SÀNG!')}`);
      case 'wrap': return SAY + P(`${hl(c.gameTitle)} của ${esc(c.presentedBy)} đến đây là kết thúc!`) + P(`Mọi người đã có thời gian vui vẻ chứ?<br>${cr('CÓ!')}`) + P('Những ai đã từng ALL-IN, hãy giơ tay nhé!') + P('Trước khi công bố kết quả, mọi người thử đoán xem ai có số điểm cao nhất nhé!');
      case 'winners': { const p = S.standingsAll || []; return SAY + P('Và sau đây là kết quả chung cuộc!') + P('Xin một tràng pháo tay!') + (p[2] ? P(`Hạng 3 thuộc về ${hl(p[2].name)} với ${p[2].points} điểm!`) : '') + (p[1] ? P(`Hạng 2 thuộc về ${hl(p[1].name)} với ${p[1].points} điểm!`) : ''); }
      case 'first': { const p = (S.standingsAll || [])[0]; return SAY + (p ? P(`Nhà vô địch ${esc(c.gameTitle)} là… ${hl(p.name)} với ${p.points} điểm!`) : '') + P(`Cảm ơn tất cả mọi người đã tham gia ${esc(c.gameTitle)}!`) + P('Hãy dành một tràng pháo tay cho tất cả người chơi!'); }
      case 'end': return SAY + P(`${esc(c.gameTitle)} xin được khép lại. Cảm ơn mọi người đã tham gia!`);
      default: return '';
    }
  }

  function answerCard() {
    if (!['question', 'answering', 'votes', 'answer', 'moves'].includes(S.phase) || !S.fullQ) return '';
    const locked = ['answer', 'moves'].includes(S.phase);
    const col = { 0: '#e8202a', 1: '#1f8ae8', 2: '#f0b000', 3: '#a000e8' }[S.answerIdx] || '#777';
    return `<button class="ans" id="ansBtn" ${locked ? 'disabled' : ''}>
      <svg class="ic" viewBox="0 0 26 26"><circle cx="13" cy="13" r="12" fill="${col}"/><text x="13" y="17.5" text-anchor="middle" font-size="12" font-weight="700" fill="#fff" font-family="sans-serif">${S.answerIdx === -1 ? '–' : L[S.answerIdx]}</text></svg>
      <span class="tx">ĐÁP ÁN ĐÚNG<b>${esc(ansText(S.answerIdx))}</b></span>
      <span class="rt">${locked ? '🔒' : 'Chạm để<br>thay đổi'}</span></button>`;
  }

  function render() {
    if (!S || !authed) return;
    const ph = S.phase;
    const canBack = ['lobby', 'intro', 'rules', 'lastcall'].includes(ph) || (ph === 'bet' && S.qIndex === 0);
    const head = `<div class="hdr">${canBack ? '<button class="back" id="back">◀</button>' : ''}<button class="menu" id="menu">•••</button><div class="lbl">${esc(label())}</div></div>`;
    const menu = sheet ? `<div class="sheet"><div class="codebox" style="padding:10px 12px">PHÒNG: ${esc(S.roomCode)} · ${S.seated} NGƯỜI</div>
      ${demo ? '<button data-m="bots">Thêm 20 người chơi ảo</button>' : ''}
      <button data-m="people">Danh sách người chơi (${S.seated})</button><button data-m="screen">Mở màn hình lớn</button><button data-m="editor">Soạn câu hỏi</button><button data-m="reset">Chơi lại từ đầu…</button><button data-m="logout">Đăng xuất</button></div>` : '';
    let body;
    if (ph === 'ready') {
      body = `<div class="center"><div class="title" style="font-size:24px">Sẵn sàng bắt đầu<br>chưa?</div>
        <div class="small">Vui lòng mở <b>${esc(window.DEMO_HOST || location.host)}/screen</b> trên màn hình lớn trước khi bắt đầu.</div></div>`;
    } else {
      body = `<div class="script" id="script">${script()}</div>`;
    }
    const revealing = false;
    const nl = nextLabel();
    const pick = picker && S.fullQ ? `<div class="picker"><div class="k">CHẠM VÀO ĐÁP ÁN ĐÚNG</div>
      ${S.fullQ.choices.map((t, i) => `<button data-pick="${i}" class="${S.answerIdx === i ? 'on' : ''}">${L[i]}: ${esc(t)}${S.answerIdx === i ? '<span class="cur">ĐANG CHỌN</span>' : ''}</button>`).join('')}
      <button data-pick="-1" class="${S.answerIdx === -1 ? 'on' : ''}">⊘ Không có đáp án đúng: mọi người giữ nguyên điểm${S.answerIdx === -1 ? '<span class="cur">ĐANG CHỌN</span>' : ''}</button>
      <div class="note">Chạm ra ngoài để giữ nguyên lựa chọn.</div></div>` : '';
    const foot = `<div class="foot">${pick}${answerCard()}${nl ? `<button class="gb gb-host" id="next" ${revealing ? 'disabled' : ''}><span>${nl}</span></button>` : ''}
      ${ph === 'scores' && S.qIndex + 2 < S.qTotal ? '<button class="skip" id="skip">»  NHẢY ĐẾN CÂU CUỐI</button>' : ''}</div>`;
    const sc = document.getElementById('script'); const keep = sc ? sc.scrollTop : 0; const keepPh = render.ph;
    if (people) body = `<div class="script people"><div class="k">NGƯỜI CHƠI (${S.seated}) · CHẠM ✕ ĐỂ XÓA TÊN KHÔNG PHÙ HỢP</div>
      ${(S.roster || []).slice().reverse().map((p) => `<div class="pr"><span class="nm">${esc(p.name)}<small>${esc(p.dept || (p.bot ? 'người chơi ảo' : ''))}</small></span><span class="pt">${p.points}</span><button data-kick="${esc(p.id)}" data-nm="${esc(p.name)}">✕</button></div>`).join('') || '<p>Chưa có ai.</p>'}
      </div><button class="skip" id="closePeople">◀ QUAY LẠI LỜI THOẠI</button>`;
    const wide = window.innerWidth >= 960;
    document.body.classList.toggle('wide', wide);
    app.innerHTML = wide ? `${head}${menu}<div class="wgrid"><div class="wl">${body}</div><div class="wr"><div class="side">${side()}</div>${foot}${nl ? '<div class="keys">Phím tắt: Space hoặc → để chuyển sang bước tiếp theo</div>' : ''}</div></div>` : head + menu + body + foot;
    const nsc = document.getElementById('script'); if (nsc && keepPh === ph) nsc.scrollTop = keep;
    render.ph = ph;
    bind();
    tick();
  }

  let lock = false;
  function bind() {
    const $ = (id) => document.getElementById(id);
    if ($('next')) $('next').onclick = () => { if (lock) return; lock = true; setTimeout(() => { lock = false; }, 700); picker = false; act('next'); };
    if ($('back')) $('back').onclick = () => act('back');
    if ($('closePeople')) $('closePeople').onclick = (e) => { e.stopPropagation(); people = false; render(); };
    app.querySelectorAll('[data-kick]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); if (confirm(`Xóa “${b.dataset.nm}” khỏi phòng? Người chơi có thể tham gia lại bằng tên khác.`)) act('kick', b.dataset.kick); }; });
    if ($('skip')) $('skip').onclick = () => { if (confirm('Bạn có muốn chuyển thẳng đến câu hỏi cuối không?')) act('skipLast'); };
    if ($('ansBtn')) $('ansBtn').onclick = (e) => { e.stopPropagation(); picker = !picker; render(); };
    app.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); picker = false; act('setAnswer', Number(b.dataset.pick)); }; });
    $('menu').onclick = (e) => { e.stopPropagation(); sheet = !sheet; render(); };
    app.querySelectorAll('[data-m]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation(); sheet = false; const m = b.dataset.m;
        if (m === 'bots') act('bots', 20);
        if (m === 'screen') window.open('/screen', '_blank');
        if (m === 'editor') window.open('/editor', '_blank');
        if (m === 'people') { people = true; }
        if (m === 'reset' && confirm('Chơi lại từ đầu? Toàn bộ người chơi và điểm hiện tại sẽ bị xóa.')) act('reset');
        if (m === 'logout') { localStorage.removeItem('uq_host'); location.reload(); return; }
        render();
      };
    });
  }
  document.addEventListener('click', () => { if (picker || sheet) { picker = false; sheet = false; render(); } });

  // ---------- wide layout (PC): live panel beside the script ----------
  function side() {
    const ph = S.phase; const round = ['bet', 'lastcall', 'question', 'answering', 'votes', 'answer', 'moves', 'scores'].includes(ph);
    const stat = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
    let h = `<div class="box"><div class="k">PHÒNG ${esc(S.roomCode)}</div><div class="stats">${stat(S.seated, 'người trong phòng')}${stat(`${Math.min(S.qIndex + 1, S.qTotal)}/${S.qTotal}`, 'câu hỏi')}
      ${round ? stat(`${S.betsLocked}/${S.roundPlayers}`, 'đã khóa bet') + stat(`${S.answersLocked}/${S.roundPlayers}`, 'đã chốt đáp án') : ''}</div></div>`;
    const q = S.fullQ;
    if (q && round) {
      const v = S.votes || [];
      h += `<div class="box"><div class="k">CÂU ${S.qIndex + 1} · ${esc(q.topic || '')}</div><div class="qq">${esc(q.question)}</div>
        ${q.choices.map((c, i) => `<div class="qc ${S.answerIdx === i ? 'on' : ''}"><span class="l l${i}">${L[i]}</span><span class="t">${esc(c)}</span>${v[i] ? `<span class="n">${v[i].count} người · ${v[i].stake} đ</span>` : ''}${S.answerIdx === i ? '<span class="ok">ĐÚNG</span>' : ''}</div>`).join('')}
        ${S.answerIdx === -1 ? '<div class="qc on"><span class="t">⊘ Không có đáp án đúng</span></div>' : ''}</div>`;
    } else if (q === null || !round) {
      const pre = ['ready', 'lobby', 'intro', 'rules'].includes(ph);
      const nx = pre && q ? `<div class="qq" style="font-size:15px">Câu 1 · ${esc(q.topic || '')}<br><span style="font-weight:500;color:rgba(255,255,255,.75)">${esc(q.question)}</span></div><div class="qq" style="font-size:13px;font-weight:500;color:rgba(255,255,255,.6)">Tổng cộng ${S.qTotal} câu. Chỉnh sửa câu hỏi tại menu ••• → Soạn câu hỏi.</div>` : '';
      if (nx) h += `<div class="box"><div class="k">SẮP TỚI</div>${nx}</div>`;
    }
    const st = (S.standings || []).slice(0, 5);
    if (st.length) h += `<div class="box"><div class="k">TOP 5</div>${st.map((r) => `<div class="sr"><span class="rk">${r.rank}</span><span class="nm">${esc(r.name)}</span><span class="pt">${r.points}</span></div>`).join('')}</div>`;
    return h;
  }
  window.addEventListener('resize', () => { const w = window.innerWidth >= 960; if (w !== document.body.classList.contains('wide') && S && authed) render(); });
  document.addEventListener('keydown', (e) => {
    if (!authed || !document.body.classList.contains('wide')) return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'Enter') { const b = document.getElementById('next'); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
  });

  let t = null;
  function tick() {
    clearTimeout(t);
    const el = document.querySelector('[data-left]');
    if (!el || !S || S.phase !== 'answering') return;
    const left = Math.max(0, Math.ceil((S.timerEnd - (Date.now() + skew)) / 1000));
    el.textContent = left > 0 ? `CÒN ${Math.min(left, S.config.answerSeconds)} GIÂY` : 'HẾT GIỜ';
    if (left > 0) t = setTimeout(tick, 250);
  }
})();

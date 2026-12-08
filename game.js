/* Ultimate Quiz – game logic shared by the Node server and the offline UI preview. */
(function (root) {
function attachGame(io, env) {
let CONFIG = env.readConfig();
const WORDS_A = ['SAO', 'HOA', 'TRANG', 'NANG', 'GIO', 'MAY', 'SONG', 'LUA', 'NGOC', 'VANG', 'XANH', 'DAO'];
const WORDS_B = ['VANG', 'MAI', 'DAO', 'SEN', 'XUAN', 'HONG', 'BIEN', 'TRANG', 'NGOC', 'LUA', 'KHOI', 'SAO'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const randCode = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Phase order for one question
const Q_PHASES = ['bet', 'lastcall', 'question', 'answering', 'votes', 'answer', 'moves', 'scores'];

let room;

// keep only well-formed questions: text, 2-4 choices, answer index inside the choices
function cleanQuestions(list) {
  const out = [];
  (Array.isArray(list) ? list : []).forEach((q, i) => {
    const ok = q && String(q.question || '').trim() && Array.isArray(q.choices) && q.choices.length >= 2 && q.choices.length <= 4
      && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.choices.length;
    if (ok) out.push({ topic: String(q.topic || ''), question: String(q.question), choices: q.choices.map(String), answer: q.answer, photos: q.photos || [] });
    else if (env.warn) env.warn(`Bỏ qua câu ${i + 1} trong questions.json: thiếu câu hỏi, cần 2–4 lựa chọn và "answer" là số thứ tự đáp án đúng (bắt đầu từ 0).`);
  });
  return out;
}

function newRoom(keepCodes) {
  CONFIG = env.readConfig();
  const questions = cleanQuestions(env.readQuestions());
  return {
    roomCode: keepCodes && room ? room.roomCode : (env.roomCode || `${pick(WORDS_A)} ${pick(WORDS_B)}`).toUpperCase(),
    hostCode: keepCodes && room ? room.hostCode : norm(env.hostCode || randCode()),
    phase: 'ready',
    qIndex: 0,
    questions,
    answerIdx: questions[0] ? questions[0].answer : 0,
    players: {},
    order: [],
    readyAt: 0,
    timerEnd: 0,
    votes: null,
    moves: null,
    standings: [],
    questionNo: 0, // how many questions played (for "You're in the game")
  };
}

let answerTimer0 = null;
function save() { if (env.save) env.save(room); }
room = (env.loadRoom && env.loadRoom()) || null;
if (!room || !room.players) room = newRoom(false);
else if (room.phase === 'answering' && room.timerEnd) answerTimer0 = setTimeout(() => timeUp(), Math.max(0, room.timerEnd - Date.now() + 200));
if (env.log) env.log(room);
// ---------- helpers ----------
const playersArr = () => room.order.map((id) => room.players[id]).filter(Boolean);
const curQ = () => room.questions[room.qIndex] || null;
const isLastQ = () => room.qIndex >= room.questions.length - 1;
const minBetFor = (p) => Math.min(CONFIG.minBet, p.points);
const clampBet = (p, v) => {
  v = Math.round(Number(v) || 0);
  if (p.points <= 0) return 0;
  return Math.max(minBetFor(p), Math.min(p.points, v));
};

function rankPlayers() {
  const arr = playersArr().slice().sort((a, b) => b.points - a.points || (b.correctCount || 0) - (a.correctCount || 0) || (a.answerMs || 0) - (b.answerMs || 0) || a.joinedAt - b.joinedAt);
  arr.forEach((p, i) => {
    p.prevRank = p.rank || null;
    p.rank = i + 1;
  });
  room.standings = arr.map((p) => ({ id: p.id, name: p.name, points: p.points, rank: p.rank, prevRank: p.prevRank, delta: p.lastDelta || 0 }));
}

function startQuestion(idx) {
  room.qIndex = idx;
  const q = curQ();
  room.answerIdx = q ? q.answer : 0;
  room.votes = null;
  room.moves = null;
  room.timerEnd = 0;
  room.readyAt = 0;
  playersArr().forEach((p) => {
    p.bet = clampBet(p, p.points <= 0 ? 0 : CONFIG.minBet);
    p.betLocked = false;
    p.inRound = p.points > 0; // 0 points: out of the game, watches only
    p.choice = null;
    p.choiceLocked = false;
    p.result = null;
  });
  room.phase = 'bet';
}

function closeBets() {
  playersArr().forEach((p) => { if (p.inRound) { p.bet = clampBet(p, p.bet); p.betLocked = true; } });
  room.phase = 'question';
}

let answerTimer = null;
// Announcement styles, by question: plain chase that lands on the right answer, fake-out on the wrong one,
// or instant (no back-and-forth at all, for surprise). Screen and phones follow room.revealAt.
const TEASE = ['plain', 'fake', 'instant', 'fake', 'plain'];
const teaseOf = (qi) => TEASE[(qi || 0) % TEASE.length];
const revealMsOf = (qi) => (teaseOf(qi) === 'instant' ? 3200 : 10000);
function startAnswering() {
  room.phase = 'answering';
  room.readyAt = Date.now() + 3500; // answers appear one by one on the big screen first
  // answerSeconds 0 = no time limit, the host closes answering
  room.timerEnd = CONFIG.answerSeconds > 0 ? room.readyAt + CONFIG.answerSeconds * 1000 : 0;
  clearTimeout(answerTimer); clearTimeout(answerTimer0);
  if (room.timerEnd) answerTimer = setTimeout(timeUp, room.timerEnd - Date.now() + 200);
}

function timeUp() {
  if (room.phase !== 'answering') return;
  playersArr().forEach((p) => { if (p.choice !== null && p.choice !== undefined && !p.choiceLocked) { p.choiceLocked = true; p.lockAt = Date.now(); } });
  room.timerEnd = Date.now();
  broadcastAll();
}

function computeVotes() {
  clearTimeout(answerTimer);
  const q = curQ();
  playersArr().forEach((p) => { if (p.inRound && p.choice !== null && p.choice !== undefined && !p.choiceLocked) { p.choiceLocked = true; p.lockAt = Date.now(); } });
  room.timerEnd = room.timerEnd ? Math.min(room.timerEnd, Date.now()) : 0;
  room.votes = q.choices.map((_, i) => {
    const ps = playersArr().filter((p) => p.inRound && p.choiceLocked && p.choice === i);
    const biggest = ps.slice().sort((a, b) => b.bet - a.bet)[0];
    return { count: ps.length, stake: ps.reduce((s, p) => s + p.bet, 0), biggest: biggest ? { name: biggest.name, bet: biggest.bet } : null };
  });
  room.phase = 'votes';
}

function scoreQuestion() {
  const correct = room.answerIdx;
  playersArr().forEach((p) => {
    if (!p.inRound) { p.lastDelta = 0; p.result = null; return; }
    const before = p.points;
    const answered = p.choiceLocked && p.choice !== null && p.choice !== undefined;
    let delta = 0;
    if (correct === -1) delta = 0;
    else if (answered && p.choice === correct) delta = p.bet;
    else delta = -p.bet;
    p.points = Math.max(0, before + delta);
    if (answered && p.choice === correct) { p.correctCount = (p.correctCount || 0) + 1; p.answerMs = (p.answerMs || 0) + Math.max(0, (p.lockAt || room.readyAt) - room.readyAt); }
    p.lastDelta = p.points - before;
    p.result = { before, after: p.points, delta: p.lastDelta, bet: p.bet, answered, correct: answered && p.choice === correct, noRight: correct === -1, allIn: p.bet > 0 && p.bet === before };
  });
  room.questionNo += 1;
  rankPlayers();
  // big moves
  const rs = playersArr().filter((p) => p.result);
  const win = rs.filter((p) => p.result.delta > 0).sort((a, b) => b.result.delta - a.result.delta || b.result.after - a.result.after)[0];
  const drop = rs.filter((p) => p.result.delta < 0).sort((a, b) => a.result.delta - b.result.delta || b.result.before - a.result.before)[0];
  const pack = (p) => (p ? { name: p.name, before: p.result.before, after: p.result.after, delta: p.result.delta, allIn: p.result.allIn } : null);
  const allInCount = rs.filter((p) => p.result.allIn).length;
  const shownAllIn = [win, drop].filter((p) => p && p.result.allIn).length;
  room.moves = { win: pack(win), drop: pack(drop), othersAllIn: Math.max(0, allInCount - shownAllIn), correctCount: rs.filter((p) => p.result.correct).length, total: rs.length };
  room.revealMs = correct === -1 ? 0 : revealMsOf(room.qIndex);
  room.tease = teaseOf(room.qIndex);
  room.revealAt = Date.now() + room.revealMs;
  room.phase = 'answer';
}

// ---------- host actions ----------
let lastNext = 0;
function hostNext() {
  const ph = room.phase;
  if (Date.now() - lastNext < 600) return; // double tap on the host phone
  lastNext = Date.now();
  switch (ph) {
    case 'ready': room.phase = 'lobby'; break;
    case 'lobby': room.phase = 'intro'; break;
    case 'intro': room.phase = 'rules'; break;
    case 'rules': if (room.questions.length) startQuestion(0); break;
    case 'bet': room.phase = 'lastcall'; break;
    case 'lastcall': closeBets(); break;
    case 'question': startAnswering(); break;
    case 'answering': computeVotes(); break;
    case 'votes': scoreQuestion(); break;
    case 'answer': room.phase = 'moves'; break;
    case 'moves': room.phase = isLastQ() ? 'wrap' : 'scores'; break;
    case 'scores': if (room.qIndex + 1 < room.questions.length) startQuestion(room.qIndex + 1); else room.phase = 'wrap'; break;
    case 'wrap': room.phase = 'winners'; break;
    case 'winners': room.phase = 'first'; break;
    case 'first': room.phase = 'end'; break;
    default: break;
  }
}

function hostBack() {
  const back = { lobby: 'ready', intro: 'lobby', rules: 'intro', lastcall: 'bet' };
  if (back[room.phase]) room.phase = back[room.phase];
  else if (room.phase === 'bet' && room.qIndex === 0) room.phase = 'rules';
}

// ---------- bots (rehearsal) ----------
const BOT_NAMES = ['NHI', 'MINH ANH', 'KHOA', 'TRANG', 'HUY', 'LINH', 'BẢO', 'VY', 'NAM', 'THƯ', 'QUÂN', 'NGA', 'PHÚC', 'AN', 'LAN', 'ĐỨC', 'HÀ', 'SƠN', 'TÂM', 'MAI', 'TUẤN', 'HẠNH', 'DŨNG', 'YẾN', 'LONG', 'THẢO', 'VINH', 'NGỌC', 'HIẾU', 'QUỲNH'];
function addBots(n) {
  for (let i = 0; i < n; i++) {
    const name = uniqueName(BOT_NAMES[i % BOT_NAMES.length]);
    addPlayer(name, 'bot_' + Math.random().toString(36).slice(2), true);
  }
}
function botsAct() {
  playersArr().filter((p) => p.bot).forEach((p) => {
    const d = 300 + Math.random() * 4000;
    if (room.phase === 'bet') setTimeout(() => {
      if (room.phase !== 'bet' && room.phase !== 'lastcall') return;
      const r = Math.random();
      p.bet = clampBet(p, r < 0.15 ? p.points : r < 0.5 ? CONFIG.minBet : Math.round((p.points * Math.random()) / 5) * 5);
      p.betLocked = Math.random() < 0.8; changed();
    }, d);
    if (room.phase === 'answering') setTimeout(() => {
      if (room.phase !== 'answering' || (room.timerEnd && Date.now() > room.timerEnd)) return;
      const q = curQ();
      if (Math.random() < 0.9) { p.choice = Math.random() < 0.55 ? q.answer : Math.floor(Math.random() * q.choices.length); p.choiceLocked = true; changed(); }
    }, 2600 + d);
  });
}

function uniqueName(name) {
  let base = String(name || '').trim().toLocaleUpperCase('vi-VN').replace(/\s+/g, ' ').slice(0, 24).split(' ').slice(0, 5).join(' ').trim() || 'NGƯỜI CHƠI'; // a Vietnamese full name: ≤24 letters, ≤5 words
  const taken = new Set(playersArr().map((p) => p.name));
  if (!taken.has(base)) return base;
  let i = 2; while (taken.has(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}

function addPlayer(name, token, bot) {
  const id = token;
  const midGame = Q_PHASES.includes(room.phase);
  const p = { id, name, points: CONFIG.startPoints, bet: CONFIG.minBet, betLocked: false, choice: null, choiceLocked: false, result: null, rank: null, prevRank: null, lastDelta: 0, joinedAt: Date.now(), bot: !!bot, inRound: midGame ? (room.phase === 'bet' || room.phase === 'lastcall') : false };
  room.players[id] = p;
  room.order.push(id);
  return p;
}

// ---------- snapshots ----------
function publicState() {
  const q = curQ();
  const ph = room.phase;
  const after = (x) => Q_PHASES.indexOf(ph) >= Q_PHASES.indexOf(x) && Q_PHASES.includes(ph);
  const ps = playersArr();
  const inRound = ps.filter((p) => p.inRound);
  return {
    phase: ph,
    now: Date.now(),
    config: { departments: CONFIG.departments || [], brandTop: CONFIG.brandTop, brandBottom: CONFIG.brandBottom, presentedBy: CONFIG.presentedBy, gameTitle: CONFIG.gameTitle, eventName: CONFIG.eventName, startPoints: CONFIG.startPoints, minBet: CONFIG.minBet, betStep: CONFIG.betStep, answerSeconds: CONFIG.answerSeconds, maxPlayers: CONFIG.maxPlayers },
    roomCode: room.roomCode,
    qIndex: room.qIndex,
    qTotal: room.questions.length,
    isLast: isLastQ(),
    seated: ps.length,
    names: ps.slice(-300).map((p) => p.name),
    q: q ? {
      topic: q.topic,
      photos: q.photos || [],
      question: after('question') ? q.question : null,
      choices: after('answering') ? q.choices : null,
      nChoices: q.choices.length,
    } : null,
    betsLocked: inRound.filter((p) => p.betLocked).length,
    roundPlayers: inRound.length,
    answersLocked: inRound.filter((p) => p.choiceLocked).length,
    readyAt: room.readyAt,
    timerEnd: room.timerEnd,
    votes: after('votes') ? room.votes : null,
    correct: after('answer') ? room.answerIdx : null,
    revealAt: room.revealAt || 0,
    revealMs: room.revealMs || 10000,
    tease: room.tease || 'plain',
    moves: after('answer') ? room.moves : null,
    standings: room.standings.slice(0, 10),
    podium: ['wrap', 'winners', 'first', 'end'].includes(ph) ? room.standings.slice(0, 3) : null,
  };
}

function hostState() {
  const q = curQ();
  return { ...publicState(), host: true, answerIdx: room.answerIdx, fullQ: q, nextTopic: room.questions[room.qIndex + 1] ? room.questions[room.qIndex + 1].topic : null, lastTopic: room.questions[room.questions.length - 1] ? room.questions[room.questions.length - 1].topic : null, players: playersArr().length, standingsAll: room.standings.slice(0, 3), roster: playersArr().map((p) => ({ id: p.id, name: p.name, dept: p.dept || '', bot: p.bot, points: p.points })) };
}

function playerState(p) {
  const pub = publicState();
  return {
    phase: pub.phase, now: pub.now, config: pub.config, qIndex: pub.qIndex, qTotal: pub.qTotal, roomCode: pub.roomCode,
    q: pub.q, readyAt: pub.readyAt, timerEnd: pub.timerEnd, correct: pub.correct, revealAt: pub.revealAt, revealMs: pub.revealMs, tease: pub.tease,
    correctLabel: pub.correct !== null && pub.correct >= 0 && curQ() ? `${'ABCD'[pub.correct]}: ${curQ().choices[pub.correct]}` : null,
    questionNo: room.questionNo,
    me: { id: p.id, name: p.name, points: p.points, bet: p.bet, betLocked: p.betLocked, choice: p.choice, choiceLocked: p.choiceLocked, result: p.result, rank: p.rank, prevRank: p.prevRank, inRound: p.inRound, total: playersArr().length },
  };
}


const sockets = { screen: new Set(), host: new Set(), players: new Map() }; // players: playerId -> Set(socket)

function sendScreens() { const s = publicState(); sockets.screen.forEach((so) => so.emit('state', s)); }
function sendHosts() { const s = hostState(); sockets.host.forEach((so) => so.emit('state', s)); }
function sendPlayer(id) { const p = room.players[id]; const set = sockets.players.get(id); if (p && set) { const s = playerState(p); set.forEach((so) => so.emit('state', s)); } }
function broadcastAll() { sendScreens(); sendHosts(); sockets.players.forEach((_, id) => sendPlayer(id)); save(); }
// light-weight change (bets/answers) – throttle screen+host updates
function changed() {
  if (changed.t) return;
  changed.t = setTimeout(() => { changed.t = null; sendScreens(); sendHosts(); save(); }, 150);
}

io.on('connection', (socket) => {
  socket.on('screen:hello', () => { sockets.screen.add(socket); socket.emit('state', publicState()); });

  // ---------- question editor (/editor) ----------
  const PRE = ['ready', 'lobby', 'intro', 'rules'];
  const isHost = (code) => norm(code) === room.hostCode;
  const pubConfig = () => { const c = env.readConfig(); return { presentedBy: c.presentedBy, startPoints: c.startPoints, minBet: c.minBet, betStep: c.betStep, answerSeconds: c.answerSeconds, maxPlayers: c.maxPlayers, departments: c.departments || [] }; };
  socket.on('editor:load', ({ code } = {}, cb) => {
    if (!cb) return; if (!isHost(code)) return cb({ ok: false });
    cb({ ok: true, questions: env.readQuestions(), config: pubConfig(), phase: room.phase, canApply: PRE.includes(room.phase), persistent: !!env.persistent });
  });
  socket.on('editor:save', ({ code, questions, config } = {}, cb) => {
    if (!cb) return; if (!isHost(code)) return cb({ ok: false, error: 'auth' });
    const errors = [];
    (Array.isArray(questions) ? questions : []).forEach((q, i) => {
      if (!String(q.question || '').trim()) errors.push({ i, msg: 'chưa có câu hỏi' });
      const ch = (q.choices || []).map((x) => String(x || '').trim());
      if (ch.length < 2 || ch.length > 4) errors.push({ i, msg: 'cần 2–4 lựa chọn' });
      else if (ch.some((x) => !x)) errors.push({ i, msg: 'có lựa chọn đang trống' });
      if (!(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < ch.length)) errors.push({ i, msg: 'chưa chọn đáp án đúng' });
    });
    if (!questions || !questions.length) errors.push({ i: -1, msg: 'cần ít nhất 1 câu hỏi' });
    if (errors.length) return cb({ ok: false, errors });
    const list = cleanQuestions(questions).map((q) => ({ ...q, topic: q.topic.trim(), question: q.question.trim(), choices: q.choices.map((x) => x.trim()), photos: (q.photos || []).slice(0, 5) }));
    env.writeQuestions(list);
    if (config && env.writeConfig) {
      const cur = env.readConfig(); const num = (v, lo, hi, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
      const next = { ...cur,
        presentedBy: String(config.presentedBy ?? cur.presentedBy).slice(0, 40),
        startPoints: num(config.startPoints, 10, 100000, cur.startPoints),
        minBet: num(config.minBet, 1, 100000, cur.minBet),
        betStep: num(config.betStep, 1, 1000, cur.betStep),
        answerSeconds: num(config.answerSeconds, 0, 300, cur.answerSeconds),
        maxPlayers: num(config.maxPlayers, 1, 1000, cur.maxPlayers),
        departments: (Array.isArray(config.departments) ? config.departments : []).map((d) => String(d).trim()).filter(Boolean).slice(0, 40) };
      env.writeConfig(next);
    }
    const applied = PRE.includes(room.phase);
    if (applied) { CONFIG = env.readConfig(); room.questions = list; room.qIndex = 0; room.answerIdx = list[0].answer; broadcastAll(); }
    cb({ ok: true, count: list.length, applied });
  });
  socket.on('editor:photo', ({ code, data } = {}, cb) => {
    if (!cb) return; if (!isHost(code)) return cb({ ok: false });
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(String(data)) || String(data).length > 3e6) return cb({ ok: false, error: 'size' });
    cb({ ok: true, url: env.savePhoto ? env.savePhoto(data) : data });
  });

  socket.on('host:auth', ({ code }, cb) => {
    if (norm(code) !== room.hostCode) return cb && cb({ ok: false });
    socket.data.host = true; sockets.host.add(socket);
    cb && cb({ ok: true }); socket.emit('state', hostState());
  });

  socket.on('host:action', ({ type, value } = {}) => {
    if (!socket.data.host) return;
    if (type === 'next') { hostNext(); if (['bet', 'answering'].includes(room.phase)) botsAct(); }
    else if (type === 'back') hostBack();
    else if (type === 'skipLast') { if (room.phase === 'scores') { startQuestion(room.questions.length - 1); botsAct(); } }
    else if (type === 'setAnswer') { if (!['answer', 'moves', 'scores'].includes(room.phase)) room.answerIdx = Number(value); }
    else if (type === 'reset') { room = newRoom(true); }
    else if (type === 'kick') { const p = room.players[value]; if (p) { delete room.players[value]; room.order = room.order.filter((id) => id !== value); const set = sockets.players.get(value); if (set) { set.forEach((so) => { so.emit('kicked'); so.data.pid = null; }); sockets.players.delete(value); } if (room.standings.length) rankPlayers(); } }
    else if (type === 'bots') { addBots(Math.min(50, Number(value) || 20)); if (['bet', 'answering'].includes(room.phase)) botsAct(); }
    broadcastAll();
  });

  socket.on('player:join', ({ code, name, token, dept } = {}, cb) => {
    if (norm(code) !== norm(room.roomCode)) return cb && cb({ ok: false, error: 'code' });
    let p = token && room.players[token];
    if (!p) {
      if (['wrap', 'winners', 'first', 'end'].includes(room.phase)) return cb && cb({ ok: false, error: 'ended' });
      if (!name) return cb && cb({ ok: true, needName: true, departments: CONFIG.departments || [] });
      if (playersArr().length >= CONFIG.maxPlayers) return cb && cb({ ok: false, error: 'full' });
      const tok = 'p_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      p = addPlayer(uniqueName(name), tok, false); p.dept = String(dept || '').slice(0, 40);
    }
    socket.data.pid = p.id;
    if (!sockets.players.has(p.id)) sockets.players.set(p.id, new Set());
    sockets.players.get(p.id).add(socket);
    cb && cb({ ok: true, token: p.id, name: p.name });
    sendPlayer(p.id); changed();
  });

  socket.on('player:bet', ({ amount, lock } = {}) => {
    const p = room.players[socket.data.pid];
    if (!p || !p.inRound || !['bet', 'lastcall'].includes(room.phase)) return;
    if (typeof amount === 'number' && !p.betLocked) p.bet = clampBet(p, amount);
    if (typeof lock === 'boolean') p.betLocked = lock;
    sendPlayer(p.id); changed();
  });

  socket.on('player:choice', ({ choice, lock } = {}) => {
    const p = room.players[socket.data.pid];
    if (!p || !p.inRound || room.phase !== 'answering') return;
    if (Date.now() < room.readyAt || (room.timerEnd && Date.now() > room.timerEnd + 300)) return;
    if (p.choiceLocked) return;
    const q = curQ();
    if (typeof choice === 'number' && choice >= 0 && choice < q.choices.length) p.choice = choice;
    if (lock && p.choice !== null) { p.choiceLocked = true; p.lockAt = Date.now(); }
    sendPlayer(p.id); changed();
  });

  socket.on('disconnect', () => {
    sockets.screen.delete(socket); sockets.host.delete(socket);
    const set = sockets.players.get(socket.data.pid);
    if (set) { set.delete(socket); if (!set.size) sockets.players.delete(socket.data.pid); }
  });
});

// setRoom: used by the offline preview to jump back/forward between scenes
// preview helpers: bots act at once, and a step that skips the double-tap guard (used to jump to any scene)
function botsNow() {
  const q = curQ();
  playersArr().filter((p) => p.bot && p.inRound).forEach((p) => {
    if (room.phase === 'bet' || room.phase === 'lastcall') { const r = Math.random(); p.bet = clampBet(p, r < 0.15 ? p.points : r < 0.5 ? CONFIG.minBet : Math.round((p.points * Math.random()) / 5) * 5); p.betLocked = true; }
    if (room.phase === 'answering' && q && Math.random() < 0.9) { p.choice = Math.random() < 0.55 ? q.answer : Math.floor(Math.random() * q.choices.length); p.choiceLocked = true; p.lockAt = Date.now(); }
  });
  changed();
}
return { getRoom: () => room, setRoom: (r) => { clearTimeout(answerTimer); clearTimeout(answerTimer0); room = r; broadcastAll(); },
  botsNow, step: () => { lastNext = 0; hostNext(); if (['bet', 'answering'].includes(room.phase)) botsAct(); broadcastAll(); } };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { attachGame }; else root.attachGame = attachGame;
})(typeof window !== 'undefined' ? window : globalThis);

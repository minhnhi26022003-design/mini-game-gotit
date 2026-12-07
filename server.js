// All In Party – realtime server (one event room per server)
const path = require('path');
const fs = require('fs');
const http = require('http');
const express = require('express');
const QRCode = require('qrcode');
const { Server } = require('socket.io');

const ROOT = __dirname;
const PORT = process.env.PORT || 3000;
// STATE_DIR: put it on a persistent disk (Render Disk) so a restart keeps players and points
const STATE_FILE = path.join(process.env.STATE_DIR || ROOT, 'state.json');

// edited questions/config and uploaded photos live in STATE_DIR (persistent disk) when set, else next to the code
const DATA = process.env.STATE_DIR || ROOT;
const UPLOADS = path.join(DATA, 'uploads');
const readJSON = (f) => { const p = path.join(DATA, f); return JSON.parse(fs.readFileSync(fs.existsSync(p) ? p : path.join(ROOT, f), 'utf8')); };
const writeJSON = (f, v) => { const p = path.join(DATA, f); fs.writeFileSync(`${p}.tmp`, JSON.stringify(v, null, 2)); fs.renameSync(`${p}.tmp`, p); };
const { attachGame } = require('./game');

// ---------- server ----------
const app = express();
// Web files live in public/. In the flat package (every file at the top level, for GitHub web upload)
// there is no public/ folder: then only page/asset files are served, never server code or data.
const PUB = path.join(ROOT, 'public');
if (fs.existsSync(PUB)) app.use(express.static(PUB, { extensions: ['html'] }));
else {
  const HIDDEN = new Set(['server.js', 'game.js']);
  app.use((req, res, next) => {
    const name = decodeURIComponent(req.path.slice(1));
    const file = /^[\w.-]+$/.test(name) && !HIDDEN.has(name) && /\.(html|css|js|webp|png|jpg|jpeg|svg|mp3|woff2?)$/i.test(name) ? name
      : /^[\w-]+$/.test(name) && fs.existsSync(path.join(ROOT, `${name}.html`)) ? `${name}.html` : null;
    if (!file || !fs.existsSync(path.join(ROOT, file))) return next();
    res.sendFile(path.join(ROOT, file));
  });
}
app.use('/uploads', express.static(UPLOADS, { maxAge: '7d' }));
app.get('/', (req, res) => res.redirect('/screen'));
app.get('/qr.svg', async (req, res) => {
  try {
    const svg = await QRCode.toString(String(req.query.d || ''), { type: 'svg', margin: 1, color: { dark: '#000000', light: '#ffffff' } });
    res.type('image/svg+xml').send(svg);
  } catch (e) { res.status(400).end(); }
});
app.get('/health', (req, res) => res.send('ok'));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, maxHttpBufferSize: 4e6 });
let saveT = null;
attachGame(io, {
  readConfig: () => readJSON('config.json'),
  readQuestions: () => readJSON('questions.json'),
  writeQuestions: (list) => writeJSON('questions.json', list),
  writeConfig: (c) => writeJSON('config.json', c),
  persistent: !!process.env.STATE_DIR,
  savePhoto: (data) => {
    fs.mkdirSync(UPLOADS, { recursive: true });
    const m = /^data:image\/(jpeg|png|webp);base64,(.*)$/.exec(data);
    const name = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    fs.writeFileSync(path.join(UPLOADS, name), Buffer.from(m[2], 'base64'));
    return `/uploads/${name}`;
  },
  roomCode: process.env.ROOM_CODE,
  hostCode: process.env.HOST_CODE,
  loadRoom: () => { try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch (e) { return null; } },
  save: (room) => { clearTimeout(saveT); saveT = setTimeout(() => { try { fs.writeFileSync(STATE_FILE, JSON.stringify(room)); } catch (e) { /* ignore */ } }, 300); },
  warn: (m) => console.warn(m),
  log: (room) => console.log(`\n  ROOM CODE: ${room.roomCode}\n  HOST CODE: ${room.hostCode}\n`),
});

server.listen(PORT, () => console.log(`All In Party running on :${PORT}  →  /screen  /host  /play`));

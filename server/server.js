// Otrava server: receives GPS / heart-rate / steps from the phone PWA,
// stores them per training session and streams them live to the dashboard.
// No dependencies: Node.js 18+ only.
//
//   PORT=8080 INGEST_TOKEN=secret VIEW_KEY=view node server.js
//
// INGEST_TOKEN  required for the phone to send data (Authorization: Bearer ...)
// VIEW_KEY      optional; if set, the dashboard/API reads need ?key=VIEW_KEY

'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = Number(process.env.PORT || 8080);
const INGEST_TOKEN = process.env.INGEST_TOKEN || 'change-me';
const VIEW_KEY = process.env.VIEW_KEY || '';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const PUBLIC_DIR = path.join(__dirname, 'public');

fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- storage ----------
// sessions: id -> { id, device, name, start, end, last, count, distance, maxHr, sumHr, nHr, steps }
const sessions = new Map();
const INDEX_FILE = path.join(DATA_DIR, 'sessions.json');
try {
  for (const s of JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'))) sessions.set(s.id, s);
} catch { /* first start */ }

let indexDirty = false;
setInterval(() => {
  if (!indexDirty) return;
  indexDirty = false;
  fs.writeFile(INDEX_FILE, JSON.stringify([...sessions.values()]), () => {});
}, 3000);

const safeId = (s) => String(s || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);

function haversine(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function num(v) { const n = Number(v); return Number.isFinite(n) ? n : undefined; }

function cleanSample(s) {
  const o = { t: num(s.t) || Date.now() };
  for (const k of ['lat', 'lon', 'acc', 'alt', 'spd', 'hr', 'steps', 'cad']) {
    const v = num(s[k]);
    if (v !== undefined) o[k] = v;
  }
  return o;
}

function ingest(body) {
  const id = safeId(body.session);
  if (!id) throw new Error('session required');
  const device = String(body.device || 'phone').slice(0, 40);
  let s = sessions.get(id);
  if (s && body.replace) { // sync from the app: full track again, drop what was there
    try { fs.unlinkSync(path.join(DATA_DIR, id + '.jsonl')); } catch (e) {}
    sessions.delete(id); s = null;
  }
  if (!s) {
    s = { id, device, name: String(body.name || '').slice(0, 80), start: null, end: null,
          count: 0, distance: 0, maxHr: 0, sumHr: 0, nHr: 0, steps: 0, lastGps: null, last: null };
    sessions.set(id, s);
  }
  if (body.ended) s.ended = true;
  const samples = (Array.isArray(body.samples) ? body.samples : []).slice(0, 5000).map(cleanSample)
    .sort((a, b) => a.t - b.t);
  if (samples.length) {
    fs.appendFileSync(path.join(DATA_DIR, id + '.jsonl'), samples.map((x) => JSON.stringify(x)).join('\n') + '\n');
  }
  for (const x of samples) {
    s.count++;
    if (!s.start || x.t < s.start) s.start = x.t;
    if (!s.end || x.t > s.end) s.end = x.t;
    if (x.lat !== undefined && x.lon !== undefined) {
      // ignore very inaccurate fixes for the distance total
      if (s.lastGps && (x.acc === undefined || x.acc < 40)) {
        const d = haversine(s.lastGps, x);
        if (d < 500) s.distance += d;
      }
      if (x.acc === undefined || x.acc < 40) s.lastGps = { lat: x.lat, lon: x.lon };
    }
    if (x.hr) { s.maxHr = Math.max(s.maxHr, x.hr); s.sumHr += x.hr; s.nHr++; }
    if (x.steps !== undefined) s.steps = Math.max(s.steps, x.steps);
    s.last = { ...(s.last || {}), ...x };
  }
  if (body.state && typeof body.state === 'object') s.state = body.state;
  s.updated = Date.now();
  indexDirty = true;
  broadcast({ type: 'update', session: publicSession(s), samples });
  return s;
}

function publicSession(s) {
  const { sumHr, nHr, lastGps, ...rest } = s;
  return { ...rest, avgHr: nHr ? Math.round(sumHr / nHr) : null };
}

function readSamples(id) {
  const f = path.join(DATA_DIR, safeId(id) + '.jsonl');
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean).sort((a, b) => a.t - b.t);
}

// ---------- live stream (Server-Sent Events) ----------
const clients = new Set();
function broadcast(msg) {
  const data = `data: ${JSON.stringify(msg)}\n\n`;
  for (const res of clients) res.write(data);
}
setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 20000);

// ---------- http ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg' };

function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(obj));
}

function readBody(req, limit = 5e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function canView(url) { return !VIEW_KEY || url.searchParams.get('key') === VIEW_KEY; }

function serveStatic(res, pathname) {
  let p = decodeURIComponent(pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      // /app -> /app/
      if (!err && st.isDirectory()) { res.writeHead(301, { Location: pathname + '/' }); return res.end(); }
      res.writeHead(404); return res.end('not found');
    }
    const headers = { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' };
    if (file.endsWith('sw.js')) headers['Cache-Control'] = 'no-cache';
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' });
      return res.end();
    }
    if (p === '/api/ingest' && req.method === 'POST') {
      const auth = req.headers.authorization || '';
      if (auth !== 'Bearer ' + INGEST_TOKEN) return send(res, 401, { error: 'bad token' });
      const body = JSON.parse(await readBody(req));
      if (body.session === 'test') return send(res, 200, { ok: true, test: true }); // "check connection" button
      if (body.check) { // sync from the app: is this track already complete here?
        const c = sessions.get(safeId(body.session));
        return send(res, 200, { ok: true, exists: !!c, count: c ? c.count : 0, ended: !!(c && c.ended) });
      }
      const s = ingest(body);
      return send(res, 200, { ok: true, session: s.id, count: s.count });
    }
    if (p === '/api/ping') return send(res, 200, { ok: true, time: Date.now() });

    if (p.startsWith('/api/')) {
      if (!canView(url)) return send(res, 401, { error: 'key required' });
      if (p === '/api/sessions') {
        const list = [...sessions.values()].map(publicSession).sort((a, b) => (b.start || 0) - (a.start || 0));
        return send(res, 200, list);
      }
      const m = p.match(/^\/api\/sessions\/([a-zA-Z0-9_-]+)$/);
      if (m) {
        const s = sessions.get(m[1]);
        if (!s) return send(res, 404, { error: 'not found' });
        return send(res, 200, { session: publicSession(s), samples: readSamples(m[1]) });
      }
      if (p === '/api/stream') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive',
          'X-Accel-Buffering': 'no' });
        res.write('retry: 3000\n\n');
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }
      return send(res, 404, { error: 'unknown endpoint' });
    }
    if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
    return serveStatic(res, p);
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
});

server.listen(PORT, () => {
  console.log(`otrava server on http://localhost:${PORT}  (dashboard: /, phone app: /app/)`);
  if (INGEST_TOKEN === 'change-me') console.log('WARNING: set INGEST_TOKEN env variable!');
});

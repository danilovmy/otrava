'use strict';
// Otrava PWA: Bluetooth heart-rate strap + GPS + step counter + metronome/music + HR alerts,
// live upload to the otrava server. Works without Google services (pure web APIs).

const $ = (id) => document.getElementById(id);
const logEl = $('log');
function log(...a) {
  const line = new Date().toLocaleTimeString() + ' ' + a.join(' ');
  console.log(line);
  logEl.textContent = (line + '\n' + logEl.textContent).slice(0, 4000);
}

// ---------------- settings ----------------
const SETTINGS = ['srvUrl', 'srvToken', 'athlete', 'upload', 'hrMax', 'hrMin', 'alertMode', 'announceKm', 'songBpm', 'metroSound'];
const cfg = JSON.parse(localStorage.getItem('otrava.cfg') || '{}');
for (const k of SETTINGS) {
  if (cfg[k] !== undefined) $(k).value = cfg[k];
  $(k).addEventListener('change', () => { cfg[k] = $(k).value; localStorage.setItem('otrava.cfg', JSON.stringify(cfg)); onSettingChange(k); });
}
let bpm = Number(cfg.bpm || 170);
const val = (k) => $(k).value;
const numVal = (k) => Number($(k).value) || 0;

// ---------------- state ----------------
const st = {
  running: false, paused: false, session: null,
  startedAt: 0, elapsedBefore: 0, // ms, pause-aware timer
  distance: 0, lastFix: null, fix: null, nextKm: 1,
  hr: null, hrAt: 0, steps: 0, stepsBase: 0, stepTimes: [],
};

// ---------------- audio ----------------
let ac = null;
function audio() {
  if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function tone(freq, dur = 0.08, when = 0, type = 'sine', gain = 0.6) {
  const a = audio(), t = when || a.currentTime;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
function say(text) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text); u.lang = 'ru-RU'; u.rate = 1.05;
  speechSynthesis.speak(u);
}

// ---------------- metronome (Web Audio scheduler) ----------------
const metro = { on: false, next: 0, timer: null, beat: 0 };
function metroClick(t) {
  const s = val('metroSound');
  const accent = metro.beat % 4 === 0;
  if (s === 'beep') tone(accent ? 1320 : 880, 0.06, t, 'sine', 0.5);
  else if (s === 'wood') tone(accent ? 900 : 700, 0.04, t, 'triangle', 0.9);
  else tone(accent ? 2000 : 1500, 0.02, t, 'square', 0.35);
  metro.beat++;
}
function metroTick() {
  const a = audio();
  while (metro.next < a.currentTime + 0.25) { metroClick(metro.next); metro.next += 60 / bpm; }
}
function setMetro(on) {
  metro.on = on;
  clearInterval(metro.timer);
  if (on) { metro.next = audio().currentTime + 0.1; metro.beat = 0; metro.timer = setInterval(metroTick, 50); }
  $('btnMetro').textContent = on ? '⏸ Метроном' : '▶ Метроном';
}
function setBpm(v) {
  bpm = Math.max(60, Math.min(240, v)); $('bpmVal').textContent = bpm;
  cfg.bpm = bpm; localStorage.setItem('otrava.cfg', JSON.stringify(cfg));
  applyMusicRate();
}
$('bpmUp').onclick = () => setBpm(bpm + 5);
$('bpmDown').onclick = () => setBpm(bpm - 5);
$('btnMetro').onclick = () => setMetro(!metro.on);
setBpm(bpm);

// ---------------- music: local files, speed matched to target BPM ----------------
const player = new Audio();
let playlist = [], track = 0;
player.preservesPitch = true; player.mozPreservesPitch = true; player.webkitPreservesPitch = true;
$('musicFiles').onchange = (e) => {
  playlist = [...e.target.files]; track = 0;
  $('musicInfo').textContent = playlist.length ? `Выбрано файлов: ${playlist.length}` : 'Музыка не выбрана';
  if (playlist.length) loadTrack();
};
function loadTrack() {
  if (player.src) URL.revokeObjectURL(player.src);
  player.src = URL.createObjectURL(playlist[track % playlist.length]);
  applyMusicRate();
}
function applyMusicRate() {
  const song = numVal('songBpm');
  // e.g. song 128 bpm, target 170 -> try 170/128=1.33 (too fast) -> also allow half/double time
  let rate = 1;
  if (song) {
    const candidates = [bpm / song, bpm / (song * 2), (bpm * 2) / song].filter((r) => r >= 0.6 && r <= 1.6);
    rate = candidates.sort((a, b) => Math.abs(1 - a) - Math.abs(1 - b))[0] || 1;
  }
  player.playbackRate = rate;
  if (playlist.length) $('musicInfo').textContent =
    `${playlist[track % playlist.length].name} · скорость ×${rate.toFixed(2)}`;
}
player.onended = () => { track++; loadTrack(); player.play(); };
$('btnMusic').onclick = () => {
  if (!playlist.length) { $('musicFiles').click(); return; }
  if (player.paused) { player.play(); $('btnMusic').textContent = '⏸ Музыка'; }
  else { player.pause(); $('btnMusic').textContent = '▶ Музыка'; }
};
$('btnNext').onclick = () => { if (!playlist.length) return; track++; loadTrack(); player.play(); $('btnMusic').textContent = '⏸ Музыка'; };

function onSettingChange(k) { if (k === 'songBpm') applyMusicRate(); }

// ---------------- heart-rate strap via Web Bluetooth (standard HR service 0x180D) ----------------
let hrDevice = null, wantHr = false;
$('btnHr').onclick = async () => {
  if (!navigator.bluetooth) {
    alert('Этот браузер не поддерживает Web Bluetooth. Открой приложение в Chrome, Edge или Opera для Android.');
    return;
  }
  if (hrDevice && hrDevice.gatt.connected) { wantHr = false; hrDevice.gatt.disconnect(); return; }
  try {
    hrDevice = await navigator.bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }], optionalServices: ['battery_service'] });
    hrDevice.addEventListener('gattserverdisconnected', onHrDisconnect);
    wantHr = true;
    await connectHr();
  } catch (e) { log('BT:', e.message); }
};
async function connectHr() {
  const server = await hrDevice.gatt.connect();
  const svc = await server.getPrimaryService('heart_rate');
  const ch = await svc.getCharacteristic('heart_rate_measurement');
  ch.addEventListener('characteristicvaluechanged', (e) => onHr(e.target.value));
  await ch.startNotifications();
  let batt = '';
  try {
    const b = await (await server.getPrimaryService('battery_service')).getCharacteristic('battery_level');
    batt = ' 🔋' + (await b.readValue()).getUint8(0) + '%';
  } catch { /* optional */ }
  log('Пульсометр подключён:', hrDevice.name + batt);
  $('btnHr').textContent = '❤ ' + (hrDevice.name || 'пульсометр') + batt + ' — отключить';
  $('pHr').className = 'pill on';
}
function onHr(dv) {
  // Heart Rate Measurement: flags bit0 -> uint16 value
  const flags = dv.getUint8(0);
  const v = flags & 1 ? dv.getUint16(1, true) : dv.getUint8(1);
  if (v > 0) { st.hr = v; st.hrAt = Date.now(); checkHrLimits(); render(); }
}
async function onHrDisconnect() {
  $('pHr').className = 'pill warn';
  $('btnHr').textContent = '❤ Подключить пульсометр';
  if (!wantHr) { $('pHr').className = 'pill'; st.hr = null; render(); return; }
  log('Пульсометр отключился, переподключаюсь…');
  if (st.running) alertUser('Пульсометр отключился', 'lost');
  for (let i = 0; i < 20 && wantHr; i++) {
    await new Promise((r) => setTimeout(r, 2000 + i * 1000));
    try { await connectHr(); return; } catch (e) { log('повтор', i + 1, e.message); }
  }
}

// ---------------- HR limit alerts ----------------
let lastAlert = 0, zoneState = 'ok';
function alertUser(text, kind) {
  const mode = val('alertMode');
  if (navigator.vibrate) navigator.vibrate(kind === 'high' ? [300, 100, 300, 100, 300] : [600, 200, 600]);
  if (mode !== 'vibrate') {
    const a = audio(), t = a.currentTime;
    const f = kind === 'high' ? [1400, 1400, 1400] : kind === 'low' ? [500, 400] : [700, 500, 300];
    f.forEach((fr, i) => tone(fr, 0.15, t + i * 0.22, 'square', 0.5));
  }
  if (mode === 'voice') setTimeout(() => say(text), 700);
}
function checkHrLimits() {
  const max = numVal('hrMax'), min = numVal('hrMin'), hr = st.hr;
  let z = 'ok';
  if (max && hr > max) z = 'high';
  else if (min && hr < min && elapsed() > 5 * 60000) z = 'low'; // ignore warm-up
  const box = $('hrBox');
  box.classList.toggle('high', z === 'high'); box.classList.toggle('low', z === 'low');
  $('hrSub').textContent = z === 'high' ? `выше ${max}!` : z === 'low' ? `ниже ${min}` : 'пульс, уд/мин';
  if (!st.running || st.paused) { zoneState = z; return; }
  const now = Date.now();
  // alert on entering a zone, then repeat every 20 s while still outside
  if (z !== 'ok' && (z !== zoneState || now - lastAlert > 20000)) {
    lastAlert = now;
    alertUser(z === 'high' ? `Пульс ${hr}. Сбавь темп.` : `Пульс ${hr}. Можно быстрее.`, z);
  }
  if (z === 'ok' && zoneState !== 'ok' && val('alertMode') === 'voice') say('Пульс в норме');
  zoneState = z;
}
$('btnTestAlert').onclick = () => alertUser('Пульс сто семьдесят. Сбавь темп.', 'high');

// ---------------- GPS ----------------
let geoWatch = null;
function haversine(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function startGps() {
  if (!navigator.geolocation) { log('Геолокация недоступна'); return; }
  geoWatch = navigator.geolocation.watchPosition(onFix, (e) => {
    log('GPS ошибка:', e.message); $('pGps').className = 'pill warn';
  }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
}
function stopGps() { if (geoWatch !== null) navigator.geolocation.clearWatch(geoWatch); geoWatch = null; $('pGps').className = 'pill'; }
function onFix(p) {
  const c = p.coords;
  const fix = { t: p.timestamp || Date.now(), lat: c.latitude, lon: c.longitude, acc: Math.round(c.accuracy),
    alt: c.altitude != null ? Math.round(c.altitude) : undefined, spd: c.speed != null ? +c.speed.toFixed(2) : undefined, fresh: true };
  st.fix = fix;
  $('pGps').className = 'pill ' + (c.accuracy < 25 ? 'on' : 'warn');
  $('pGps').textContent = 'GPS ±' + Math.round(c.accuracy) + 'м';
  if (!st.running || st.paused || c.accuracy > 35) return;
  if (st.lastFix) {
    const d = haversine(st.lastFix, fix);
    // skip jitter when standing still and teleports
    if (d < Math.max(3, c.accuracy / 3)) return;
    if (d / Math.max(1, (fix.t - st.lastFix.t) / 1000) > 15) return; // >54 km/h: glitch
    st.distance += d;
    if (val('announceKm') === '1' && st.distance >= st.nextKm * 1000) {
      const paceS = elapsed() / 1000 / (st.distance / 1000);
      say(`${st.nextKm} километр. Темп ${Math.floor(paceS / 60)} ${Math.round(paceS % 60)}.` + (st.hr ? ` Пульс ${st.hr}.` : ''));
      st.nextKm++;
    }
  }
  st.lastFix = fix;
}

// ---------------- steps from the accelerometer ----------------
// Simple peak detector on |acceleration|. Works while the screen is on (Wake Lock keeps it on).
const acc = { avg: 9.8, prevHigh: false, last: 0 };
function onMotion(e) {
  const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
  const m = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
  acc.avg = acc.avg * 0.95 + m * 0.05; // slow baseline (gravity)
  const d = m - acc.avg, now = Date.now();
  // count a step on each rising edge above +1.6 m/s², re-arm when it falls back below +0.5
  if (d > 1.6 && !acc.prevHigh && now - acc.last > 250) {
    acc.prevHigh = true; acc.last = now;
    if (st.running && !st.paused) { st.steps++; st.stepTimes.push(now); }
  } else if (d < 0.5) acc.prevHigh = false;
}
async function startMotion() {
  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    try { await DeviceMotionEvent.requestPermission(); } catch { /* iOS only */ }
  }
  window.addEventListener('devicemotion', onMotion);
}
function cadence() {
  const now = Date.now();
  st.stepTimes = st.stepTimes.filter((t) => now - t < 15000);
  if (st.stepTimes.length < 6) return null;
  const span = (now - st.stepTimes[0]) / 1000;
  return Math.round(st.stepTimes.length / span * 60);
}

// ---------------- wake lock (keep screen on => GPS, sensors keep running) ----------------
let wakeLock = null;
async function lockScreen() {
  try { if ('wakeLock' in navigator) { wakeLock = await navigator.wakeLock.request('screen'); } } catch (e) { log('WakeLock:', e.message); }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && st.running) lockScreen();
  if (document.visibilityState === 'hidden' && st.running) log('Приложение свернуто — GPS может остановиться');
});

// ---------------- recording + upload queue ----------------
let queue = JSON.parse(localStorage.getItem('otrava.queue') || '[]');
let sampleTimer = null, uploadTimer = null, uploading = false;
const elapsed = () => st.elapsedBefore + (st.running && !st.paused ? Date.now() - st.startedAt : 0);

function takeSample() {
  if (!st.running || st.paused) return;
  const s = { t: Date.now(), steps: st.steps };
  if (st.hr && Date.now() - st.hrAt < 5000) s.hr = st.hr;
  const cad = cadence(); if (cad) s.cad = cad;
  if (st.fix && st.fix.fresh) {
    Object.assign(s, { lat: st.fix.lat, lon: st.fix.lon, acc: st.fix.acc, alt: st.fix.alt, spd: st.fix.spd });
    st.fix.fresh = false;
  }
  queue.push(s);
  if (queue.length > 50000) queue.splice(0, queue.length - 50000);
  if (queue.length % 10 === 0) persistQueue();
  render();
}
function persistQueue() {
  try { localStorage.setItem('otrava.queue', JSON.stringify(queue)); } catch { /* quota */ }
  $('queueInfo').textContent = queue.length ? `Не отправлено точек: ${queue.length}` : 'Всё отправлено';
}
function serverBase() { return (val('srvUrl') || location.origin).replace(/\/+$/, ''); }

async function upload(extra = {}) {
  if (uploading || val('upload') !== '1' || !st.session) return;
  if (!queue.length && !extra.ended) return;
  uploading = true;
  const batch = queue.slice(0, 500);
  try {
    const r = await fetch(serverBase() + '/api/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + val('srvToken') },
      body: JSON.stringify({ session: st.session, device: navigator.userAgent.match(/\(([^;)]+;[^;)]+)/)?.[1] || 'phone',
        name: val('athlete') || 'Тренировка', samples: batch, ...extra }),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status + (r.status === 401 ? ' (проверь токен)' : ''));
    queue.splice(0, batch.length);
    $('pNet').className = 'pill on';
  } catch (e) {
    $('pNet').className = 'pill warn';
    log('Отправка:', e.message);
  } finally { uploading = false; persistQueue(); }
}
$('btnTestSrv').onclick = async () => {
  try {
    const r = await fetch(serverBase() + '/api/ingest', { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + val('srvToken') },
      body: JSON.stringify({ session: 'test', name: 'проверка связи', samples: [] }) });
    alert(r.ok ? 'Связь есть, токен верный' : 'Сервер ответил ' + r.status + (r.status === 401 ? ': неверный токен' : ''));
  } catch (e) { alert('Нет связи: ' + e.message); }
};

// ---------------- start / pause / stop ----------------
async function start() {
  audio(); // unlock audio on user gesture
  if (!st.running) {
    if (queue.length && st.session === null) await flushOld();
    Object.assign(st, { running: true, paused: false, session: new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '-' +
      Math.random().toString(36).slice(2, 6), startedAt: Date.now(), elapsedBefore: 0, distance: 0, lastFix: null,
      nextKm: 1, steps: 0, stepTimes: [] });
    localStorage.setItem('otrava.session', st.session);
    sampleTimer = setInterval(takeSample, 1000);
    uploadTimer = setInterval(upload, 5000);
    say('Старт');
    log('Старт тренировки', st.session);
  } else if (st.paused) {
    st.paused = false; st.startedAt = Date.now(); st.lastFix = null; say('Продолжаем');
  } else {
    st.elapsedBefore = elapsed(); st.paused = true; say('Пауза');
  }
  lockScreen();
  $('btnStart').textContent = st.paused ? '▶ Продолжить' : '⏸ Пауза';
  $('btnStop').disabled = false;
  render();
}
async function stop() {
  if (!confirm('Закончить тренировку?')) return;
  st.elapsedBefore = elapsed(); st.running = false; st.paused = false;
  clearInterval(sampleTimer); clearInterval(uploadTimer);
  persistQueue();
  say('Тренировка закончена');
  for (let i = 0; i < 20 && queue.length; i++) { await upload(); if (uploading) await new Promise((r) => setTimeout(r, 500)); }
  await upload({ ended: true });
  if (wakeLock) { wakeLock.release(); wakeLock = null; }
  $('btnStart').textContent = '▶ Старт'; $('btnStop').disabled = true;
  render();
}
// leftovers from a previous run that was not fully uploaded
async function flushOld() {
  st.session = localStorage.getItem('otrava.session');
  if (!st.session) { queue = []; return; }
  for (let i = 0; i < 20 && queue.length; i++) await upload();
}
$('btnStart').onclick = start;
$('btnStop').onclick = stop;

// ---------------- render ----------------
function fmt(ms) {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600);
  return (h ? h + ':' : '') + String(Math.floor(s / 60) % 60).padStart(h ? 2 : 1, '0') + ':' + String(s % 60).padStart(2, '0');
}
function render() {
  const fresh = st.hr && Date.now() - st.hrAt < 5000;
  $('hr').textContent = fresh ? st.hr : '--';
  const ms = elapsed();
  $('time').textContent = fmt(ms);
  $('dist').textContent = (st.distance / 1000).toFixed(2);
  const paceS = st.distance > 50 ? ms / 1000 / (st.distance / 1000) : 0;
  $('pace').textContent = paceS && paceS < 3600 ? Math.floor(paceS / 60) + ':' + String(Math.floor(paceS % 60)).padStart(2, '0') : '–';
  const spd = st.fix && st.fix.spd != null && Date.now() - st.fix.t < 10000 ? st.fix.spd * 3.6 : null;
  $('speed').textContent = spd != null ? spd.toFixed(1) : '–';
  $('steps').textContent = st.steps;
  const cad = cadence(); $('cad').textContent = cad || '–';
}
setInterval(render, 1000);

// ---------------- boot ----------------
startGps();
startMotion();
persistQueue();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => log('SW:', e.message));
if (!window.isSecureContext) log('ВНИМАНИЕ: нужен HTTPS, иначе GPS и Bluetooth не работают');
if (!navigator.bluetooth) log('Web Bluetooth недоступен в этом браузере — нужен Chrome/Edge/Opera');

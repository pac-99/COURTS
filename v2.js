/* COURTS 2.0 — two tracks: Vision (Roboflow) and Community (check-ins). No build step, no API keys needed to run. */
(function () {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

/* ---------- constants ---------- */
const PB_ICON = '<svg class="ppi" viewBox="0 0 40 40" aria-hidden="true"><g transform="rotate(-32 17 20)"><rect x="14.6" y="24" width="4.8" height="13" rx="2.4" fill="#0849b4"/><rect x="6" y="2" width="22" height="25" rx="8.5" fill="#0a63f0"/><rect x="9" y="5" width="16" height="19" rx="6" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/></g><circle cx="30" cy="29" r="7.5" fill="#d7f23a" stroke="#a9c20f" stroke-width="1.3"/><circle cx="27.5" cy="26.5" r="1.2" fill="#8da30a"/><circle cx="32" cy="26.5" r="1.2" fill="#8da30a"/><circle cx="30" cy="30" r="1.2" fill="#8da30a"/><circle cx="26.8" cy="31" r="1.2" fill="#8da30a"/><circle cx="33" cy="31.5" r="1.2" fill="#8da30a"/></svg>';
const SP = {
  pickleball: { icon: PB_ICON, name: 'Pickleball', per: 4 }
};
const ST = {
  available: { label: 'Open', color: 'var(--green)', tint: '#e0f5ea', ink: '#0d7a4b' },
  busy: { label: 'Busy', color: 'var(--amber)', tint: '#fff1d6', ink: '#a15c00' },
  full: { label: 'Full', color: 'var(--red)', tint: '#ffe5e3', ink: '#c5221a' },
  unknown: { label: 'No data', color: 'var(--grey)', tint: '#eef1f5', ink: '#5d6b7e' }
};
const LEVELS = [
  { n: 1, label: 'Empty', occ: 0.05, color: '#16a34a' },
  { n: 2, label: 'Light', occ: 0.28, color: '#84cc16' },
  { n: 3, label: 'Moderate', occ: 0.55, color: '#f59e0b' },
  { n: 4, label: 'Busy', occ: 0.8, color: '#f97316' },
  { n: 5, label: 'Full', occ: 0.97, color: '#dc2626' }
];
const MODELS = [
  { id: 'pickleball-people-detection/1', name: 'Pickleball people (YOLOv8n)', count: ['people'] }
];
const PB_MODEL = MODELS[0].id;
const rfKey = () => (window.COURTS_CONFIG && window.COURTS_CONFIG.roboflowKey) || state.rf.key || '';
const COURTS = window.COURTS_DATA;
const FRAMES = window.VISION_FRAMES.map(f => ({ ...f, preds: f.preds.map(p => ({ x: p[0], y: p[1], width: p[2], height: p[3], confidence: p[4], class: p[5] })) }));
const DEFAULT_CENTER = [37.7749, -122.4194];

/* ---------- state ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('courts2.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('courts2.' + k, JSON.stringify(v)); } catch (e) {} }
};
const params = new URLSearchParams(location.search);
const state = {
  track: params.get('track') === 'community' ? 'community' : params.get('track') === 'vision' ? 'vision' : store.get('track', 'vision'),
  view: 'explore', tab: 'report', mob: 'list', status: 'all', q: '', sel: null,
  favs: store.get('favs', []), alerts: store.get('alerts', []), premium: store.get('premium', false),
  checkins: store.get('checkins', []), user: store.get('user', { name: 'Guest player', points: 0 }),
  rf: store.get('rf', { key: '', model: MODELS[0].id }),
  demoHour: null, labOv: {}, pos: null, anon: false
};
const save = () => { store.set('track', state.track); store.set('favs', state.favs); store.set('alerts', state.alerts); store.set('premium', state.premium); store.set('checkins', state.checkins); store.set('user', state.user); store.set('rf', state.rf); };
const byId = id => COURTS.find(c => c.id === +id);
const nowHour = () => state.demoHour != null ? state.demoHour : (new Date().getHours() + new Date().getMinutes() / 60);
const cap = c => c.courts * SP[c.sport].per;

/* ---------- deterministic random ---------- */
function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hourFactor(h) {
  const pts = [[0, .02], [6, .1], [8, .35], [12, .45], [15, .5], [17, .85], [19, 1], [21, .5], [23, .08], [24, .02]];
  h = ((h % 24) + 24) % 24;
  for (let i = 1; i < pts.length; i++) if (h <= pts[i][0]) { const [a, fa] = pts[i - 1], [b, fb] = pts[i]; return fa + (fb - fa) * (h - a) / (b - a); }
  return .02;
}

/* ---------- community reports ---------- */
let reports = [];  // {court, level, ts, seed, user}
function seedReports() {
  reports = reports.filter(r => !r.seed);
  const now = Date.now();
  COURTS.forEach(c => {
    const r = rng(c.id * 97 + Math.round(nowHour() * 4));
    const n = 2 + Math.round(c.pop * 3 * r());
    for (let i = 0; i < n; i++) {
      const age = 3 + r() * 110;
      const f = Math.min(1, hourFactor(nowHour() - age / 60) * c.pop * (0.8 + r() * 0.4));
      const lv = Math.max(1, Math.min(5, 1 + Math.round(f * 4.2)));
      reports.push({ court: c.id, level: lv, ts: now - age * 60000, seed: true, user: ['Maya', 'Leo', 'Sam', 'Jo', 'Ines', 'Theo'][Math.floor(r() * 6)] });
    }
  });
  state.checkins.forEach(k => { if (!reports.find(r => r.ts === k.ts && r.court === k.court)) reports.push({ court: k.court, level: k.level, ts: k.ts, user: 'You' }); });
}
function commOcc(c) {
  const now = Date.now(); let w = 0, s = 0, n = 0, last = 0;
  reports.filter(r => r.court === c.id).forEach(r => {
    const age = (now - r.ts) / 60000; if (age > 120) return;
    const wt = Math.exp(-age / 35) * (r.user === 'You' ? 1.2 : 1);
    w += wt; s += wt * LEVELS[r.level - 1].occ; n++; last = Math.max(last, r.ts);
  });
  return n ? { occ: s / w, n, ts: last } : null;
}

/* ---------- vision simulation ---------- */
const sim = {};
function simInit() {
  COURTS.filter(c => c.cam).forEach(c => { sim[c.id] = { players: [], count: 0, ts: Date.now() }; simStep(c, true); });
}
function simTarget(c) { const r = Math.random(); return Math.max(0, Math.min(Math.round(cap(c) * 1.1), Math.round(cap(c) * hourFactor(nowHour()) * c.pop * (0.85 + 0.3 * r)))); }
function simStep(c, snap) {
  const s = sim[c.id]; if (!s) return;
  const t = simTarget(c);
  let n = s.count;
  if (snap) n = t; else if (n < t) n += 1 + (Math.random() < .3); else if (n > t) n -= 1 + (Math.random() < .3);
  n = Math.max(0, n);
  while (s.players.length < n) s.players.push({ x: .08 + Math.random() * .84, y: .1 + Math.random() * .8, vx: (Math.random() - .5) * .05, vy: (Math.random() - .5) * .05, conf: .62 + Math.random() * .35, hue: Math.floor(Math.random() * 360) });
  while (s.players.length > n) s.players.splice(Math.floor(Math.random() * s.players.length), 1);
  s.count = n; s.ts = Date.now();
}
function simMove(dt) {
  Object.values(sim).forEach(s => s.players.forEach(p => {
    p.vx += (Math.random() - .5) * .02; p.vy += (Math.random() - .5) * .02;
    p.vx = Math.max(-.07, Math.min(.07, p.vx)); p.vy = Math.max(-.07, Math.min(.07, p.vy));
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.x < .04 || p.x > .96) { p.vx *= -1; p.x = Math.max(.04, Math.min(.96, p.x)); }
    if (p.y < .06 || p.y > .94) { p.vy *= -1; p.y = Math.max(.06, Math.min(.94, p.y)); }
  }));
}

/* ---------- unified reading ---------- */
function statusOf(occ) { return occ == null ? 'unknown' : occ < .4 ? 'available' : occ < .85 ? 'busy' : 'full'; }
function reading(c) {
  const k = cap(c);
  if (state.track === 'vision') {
    const ov = state.labOv[c.id];
    if (ov) return { src: 'lab', count: ov.count, occ: Math.min(1, ov.count / k), ts: ov.ts, cap: k };
    if (c.cam && sim[c.id]) { const s = sim[c.id]; return { src: 'camera', count: s.count, occ: Math.min(1, s.count / k), ts: s.ts, cap: k }; }
  }
  const m = commOcc(c);
  if (m) return { src: 'community', occ: m.occ, n: m.n, ts: m.ts, cap: k, count: null };
  return { src: 'none', occ: null, cap: k };
}
const ago = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
function srcBadge(r) {
  if (r.src === 'camera') return '<span class="src vis">📷 Camera · live</span>';
  if (r.src === 'lab') return '<span class="src vis">🧪 Roboflow lab · ' + ago(r.ts) + '</span>';
  if (r.src === 'community') return '<span class="src">👥 ' + r.n + ' report' + (r.n > 1 ? 's' : '') + ' · ' + ago(r.ts) + '</span>';
  return '<span class="src">No reports yet</span>';
}
const pill = st => '<span class="pill" style="background:' + ST[st].tint + ';color:' + ST[st].ink + '"><i style="background:' + ST[st].color + '"></i>' + ST[st].label + '</span>';
function waitEst(r) { if (r.occ == null || r.occ < .85) return 0; return Math.max(5, Math.round(((r.count != null ? r.count : r.occ * r.cap) - r.cap * .8) * 4)); }
function dist(c) {
  const p = state.pos || { lat: DEFAULT_CENTER[0], lng: DEFAULT_CENTER[1] };
  const R = 6371, dLat = (c.lat - p.lat) * Math.PI / 180, dLng = (c.lng - p.lng) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(p.lat * Math.PI / 180) * Math.cos(c.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a)) * 0.621371;
}

/* ---------- toast / modal ---------- */
function toast(msg) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; $('#toasts').appendChild(d); setTimeout(() => d.remove(), 3400); }
function modal(html) { const m = $('#modal'); m.innerHTML = '<div class="modal"><div class="sheet"><div class="grabber"></div>' + html + '</div></div>'; $('.modal', m).addEventListener('click', e => { if (e.target.classList.contains('modal')) closeModal(); }); }
function closeModal() { $('#modal').innerHTML = ''; }

/* ---------- map ---------- */
let map, markers = {};
function initMap() {
  map = L.map('map', { zoomControl: false, attributionControl: false }).setView(DEFAULT_CENTER, 12);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.control.attribution({ position: 'topright', prefix: false }).addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
  COURTS.forEach(c => {
    const m = L.marker([c.lat, c.lng], { icon: pinIcon(c) }).addTo(map);
    m.on('click', () => pinClick(c.id));
    markers[c.id] = m;
  });
  fitAll();
}
function pinIcon(c) {
  const r = reading(c), st = statusOf(r.occ);
  const lbl = r.count != null ? r.count : (r.occ == null ? '?' : LEVELS[Math.min(4, Math.floor(r.occ * 5))].n);
  return L.divIcon({ className: '', html: '<div class="pin s-' + st + (state.sel === c.id ? ' sel' : '') + '"><span>' + lbl + '</span></div>', iconSize: [34, 42], iconAnchor: [17, 42] });
}
function updatePins() {
  COURTS.forEach(c => {
    const vis = matches(c);
    const m = markers[c.id]; if (!m) return;
    m.setIcon(pinIcon(c));
    if (vis && !map.hasLayer(m)) m.addTo(map);
    if (!vis && map.hasLayer(m)) map.removeLayer(m);
  });
}
/* bottom sheet (mobile) + map padding so pins stay clear of the panel */
const sheet = { d: 'half' };
function sheetHeights() { const H = ($('#v-explore') && $('#v-explore').clientHeight) || 600; return { peek: 176, half: Math.round(H * .5), full: H - 6 }; }
function applySheet(anim) {
  const p = $('#panel'); if (!p) return;
  if (!isMobile()) { p.style.height = ''; p.style.transition = ''; p.classList.remove('peek', 'full'); return; }
  p.style.transition = anim ? 'height .3s cubic-bezier(.2,.8,.2,1)' : 'none';
  p.style.height = sheetHeights()[sheet.d] + 'px';
  p.classList.toggle('peek', sheet.d === 'peek'); p.classList.toggle('full', sheet.d === 'full');
}
function setSheet(d, anim = true) { sheet.d = d; applySheet(anim); }
function mapPad() {
  if (isMobile()) { const hs = sheetHeights(); return { paddingTopLeft: [28, 36], paddingBottomRight: [28, Math.min(hs[sheet.d], hs.half) + 16] }; }
  return { paddingTopLeft: [444, 50], paddingBottomRight: [60, 50] };
}
function fitAll() { const v = COURTS.filter(matches); if (v.length) map.fitBounds(L.latLngBounds(v.map(c => [c.lat, c.lng])), { ...mapPad(), maxZoom: 14 }); }
function focusCourt(c) {
  const z = Math.max(map.getZoom(), 14), p = map.project([c.lat, c.lng], z), hs = sheetHeights();
  const off = isMobile() ? L.point(0, Math.min(hs[sheet.d], hs.half) / 2) : L.point(-208, 0);
  map.flyTo(map.unproject(p.add(off), z), z, { duration: .6 });
}

/* ---------- filters / list ---------- */
function matches(c) {
  if (state.status !== 'all' && statusOf(reading(c).occ) !== state.status) return false;
  if (state.q) { const q = state.q.toLowerCase(); if (!(c.name + ' ' + c.address + ' ' + c.sport).toLowerCase().includes(q)) return false; }
  return true;
}
function futureOcc(c, h, dow) { return Math.min(1, hourFactor(h) * c.pop * (dow === 0 || dow === 6 ? 1.25 : 1)); }
function sparkHTML(c) {
  const h0 = Math.floor(nowHour()); let out = '';
  for (let i = 0; i < 10 && h0 + i <= 22; i++) { const v = futureOcc(c, h0 + i, new Date().getDay()); out += '<i style="height:' + Math.max(14, v * 100) + '%;background:' + ST[statusOf(v)].color + '"></i>'; }
  return '<div class="spark" title="Forecast, next hours">' + out + '</div>';
}
const playersTxt = r => r.count != null ? r.count + '<i>/' + r.cap + '</i>' : r.occ != null ? '≈' + Math.round(r.occ * r.cap) + '<i>/' + r.cap + '</i>' : '–';
function detailLine(r) {
  const base = r.count != null ? r.count + ' of ' + r.cap + ' players' : r.occ != null ? '≈ ' + Math.round(r.occ * r.cap) + ' of ' + r.cap + ' players' : 'No reports yet';
  const w = waitEst(r); return base + (w ? ' · ~' + w + ' min wait' : '');
}

/* ---------- paddle infographic ---------- */
const paddleSVG = (on, col, w) => {
  const dot = on ? '#fff' : '#d3dbe8', o = on ? ' opacity=".85"' : '', d = (x, y) => '<circle cx="' + x + '" cy="' + y + '" r="1.3" fill="' + dot + '"' + o + '/>';
  return '<svg class="pd' + (on ? ' on' : '') + '" width="' + w + '" height="' + Math.round(w * 1.55) + '" viewBox="0 0 24 37" aria-hidden="true"><rect x="9.8" y="23" width="4.4" height="12.5" rx="2.2" fill="' + (on ? col : '#cdd6e4') + '"/><rect x="3" y="1.5" width="18" height="23" rx="7" fill="' + (on ? col : '#fff') + '" stroke="' + (on ? col : '#c3cddd') + '" stroke-width="2"/>' + d(9, 8) + d(15, 8) + d(9, 13) + d(15, 13) + d(9, 18) + d(15, 18) + '</svg>';
};
function boardData(c, r) {
  const n = r.count != null ? r.count : r.occ != null ? Math.round(r.occ * r.cap) : null;
  if (n == null) return null;
  let left = n; const rows = [];
  for (let i = 0; i < c.courts; i++) { const k = Math.min(4, left); left -= k; rows.push(k); }
  const inUse = rows.filter(k => k > 0).length;
  return { n, rows, inUse, free: c.courts - inUse, waiting: left };
}
function stripHTML(c, r, st) {
  const d = boardData(c, r);
  if (!d) return '<div class="pdrow"><span class="muted">No data yet</span></div>';
  return '<div class="pdrow"><div class="pds">' + d.rows.map(k => paddleSVG(k > 0, ST[st].color, 15)).join('') + '</div><span>' + d.free + ' of ' + c.courts + ' court' + (c.courts > 1 ? 's' : '') + ' free</span></div>';
}
function boardHTML(c, r, st) {
  const d = boardData(c, r), col = ST[st].color;
  if (!d) return '<div class="blk"><div class="h2">Courts</div><div class="muted">No data yet. Be the first to check in.</div></div>';
  return '<div class="blk" id="board"><div class="bhead"><div><small>Courts free</small><b>' + d.free + '<i>/' + c.courts + '</i></b></div><div class="bkey">' + paddleSVG(true, col, 12) + ' playing ' + paddleSVG(false, col, 12) + ' open spot</div></div>' +
    d.rows.map((k, i) => '<div class="brow"><div class="bcourt"><b>Court ' + (i + 1) + '</b><span>' + (k === 0 ? 'Free' : k === 4 ? 'In play' : (4 - k) + ' open spot' + (4 - k > 1 ? 's' : '')) + '</span></div><div class="pds">' + [0, 1, 2, 3].map(j => paddleSVG(j < k, col, 22)).join('') + '</div></div>').join('') +
    (d.waiting ? '<div class="bwait">+ ' + d.waiting + ' waiting for a court</div>' : '') +
    '<div class="muted" style="margin-top:10px">Estimated layout: 4 paddles per court (doubles). Real positions come from the camera in production.</div></div>';
}
function cardHTML(c) {
  const r = reading(c), st = statusOf(r.occ), fav = state.favs.includes(c.id);
  const wt = waitEst(r);
  return '<article class="court" tabindex="0" data-open="' + c.id + '" aria-label="' + esc(c.name) + ', ' + ST[st].label + '">' +
    '<div class="chead"><div class="av">' + SP[c.sport].icon + '</div><div class="ct"><div class="nm">' + esc(c.name) + '</div><div class="sub">' + SP[c.sport].name + ' · ' + c.courts + ' court' + (c.courts > 1 ? 's' : '') + ' · ' + dist(c).toFixed(1) + ' mi</div></div>' + pill(st) + '</div>' +
    '<div class="stats3"><div><small>Players</small><b>' + playersTxt(r) + '</b></div><div><small>Wait</small><b class="t">' + (r.occ == null ? '–' : wt ? '~' + wt + ' min' : 'None') + '</b></div><div><small>Next hours</small>' + sparkHTML(c) + '</div></div>' +
    stripHTML(c, r, st) +
    '<div class="cfoot">' + srcBadge(r) + '<button class="fav ' + (fav ? 'on' : '') + '" data-fav="' + c.id + '" aria-label="' + (fav ? 'Remove from' : 'Add to') + ' favorites">' + (fav ? '♥' : '♡') + '</button></div></article>';
}
const GRAB = '<div class="grab" aria-label="Drag to resize"><i></i></div>';
function renderPanel() {
  const p = $('#panel');
  if (state.sel) { renderDetail(); return; }
  const list = COURTS.filter(matches).sort((a, b) => dist(a) - dist(b));
  const favs = COURTS.filter(c => state.favs.includes(c.id));
  p.innerHTML = GRAB +
    '<div class="h1">Pickleball nearby</div>' +
    '<div class="hint">' + (state.track === 'vision' ? 'Live player counts from cameras. Courts without a camera use check-ins.' : 'Status from recent player check-ins.') + '</div>' +
    '<div class="search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="q" type="search" aria-label="Search courts" placeholder="Search pickleball courts" value="' + esc(state.q) + '"></div>' +
    '<div class="seg full" role="group" aria-label="Status filter">' + ['all', 'available', 'busy', 'full'].map(s => '<button class="' + (state.status === s ? 'on' : '') + '" data-status="' + s + '">' + (s === 'all' ? 'Any' : ST[s].label) + '</button>').join('') + '</div>' +
    (favs.length ? '<div class="h2 big">Saved</div><div id="favs">' + favs.map(cardHTML).join('') + '</div>' : '') +
    '<div class="h2 big" style="margin-top:20px">Nearby · ' + list.length + '</div><div id="cards">' + (list.map(cardHTML).join('') || '<div class="card muted">No courts match those filters.</div>') + '</div>';
}
function refreshCards() {
  if (state.sel) { updateDetail(); return; }
  const c = $('#cards'); if (!c) return;
  const list = COURTS.filter(matches).sort((a, b) => dist(a) - dist(b));
  c.innerHTML = list.map(cardHTML).join('') || '<div class="card muted">No courts match those filters.</div>';
  const f = $('#favs'); if (f) f.innerHTML = COURTS.filter(x => state.favs.includes(x.id)).map(cardHTML).join('');
}

/* ---------- court detail ---------- */
function busyData(c) { const out = []; for (let h = 6; h <= 22; h++) out.push({ h, v: Math.min(1, hourFactor(h) * c.pop) }); return out; }
const fmtH = h => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');
function chartHTML(c) {
  const d = busyData(c), nh = Math.floor(nowHour());
  const best = d.filter(x => x.h >= 8 && x.h <= 20).sort((a, b) => a.v - b.v)[0];
  const bars = d.map(x => '<i class="' + (x.v < .4 ? 'l0' : x.v < .75 ? 'l1' : 'l2') + (x.h === nh ? ' now' : '') + '" style="height:' + Math.max(4, x.v * 100) + '%" title="' + fmtH(x.h) + '"></i>').join('');
  return { best: fmtH(best.h), html: '<div class="chart">' + bars + '</div><div class="chartx"><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>10 PM</span></div>' };
}
/* weather via Open-Meteo (free, no API key) */
const wx = {};
async function fetchWx(c) {
  if (wx[c.id]) return; wx[c.id] = { loading: true };
  try {
    const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + c.lat + '&longitude=' + c.lng + '&hourly=temperature_2m,precipitation_probability,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&temperature_unit=fahrenheit&timezone=auto&forecast_days=5');
    if (!r.ok) throw new Error('wx'); wx[c.id] = await r.json();
  } catch (e) { wx[c.id] = { error: true }; }
  if (state.sel === c.id && state.tab === 'forecast') renderDetail();
}
const wxIcon = k => k == null ? '' : k === 0 ? '☀️' : k <= 3 ? '⛅' : k < 50 ? '🌫️' : k < 70 ? '🌧️' : k < 80 ? '❄️' : k < 90 ? '🌦️' : '⛈️';
function forecastHTML(c) {
  fetchWx(c); const w = wx[c.id] && wx[c.id].hourly ? wx[c.id] : null, now = new Date(), nh = Math.floor(nowHour());
  const days = [...Array(5).keys()], hrs = [...Array(16).keys()].map(i => i + 6);
  let best = null;
  const rows = days.map(d => {
    const dt = new Date(now.getTime() + d * 864e5), dow = dt.getDay();
    const cells = hrs.map(h => {
      const v = futureOcc(c, h, dow), rain = w ? (w.hourly.precipitation_probability[d * 24 + h] || 0) : 0, tmp = w ? w.hourly.temperature_2m[d * 24 + h] : null;
      const past = d === 0 && h < nh;
      if (!past && d < 2 && h >= 7 && h <= 20) { const sc = v + rain / 100 * .8 + (tmp != null && (tmp < 45 || tmp > 95) ? .3 : 0); if (!best || sc < best.sc) best = { sc, d, h, rain, tmp }; }
      return '<i class="' + (past ? 'past ' : '') + (d === 0 && h === nh ? 'nowc ' : '') + (rain >= 50 ? 'wet' : '') + '" style="background-color:' + ST[statusOf(v)].color + '" title="' + fmtH(h) + ' · ' + Math.round(v * 100) + '% full' + (w ? ' · ' + rain + '% rain' : '') + '"></i>';
    }).join('');
    const wd = w ? '<div class="wxchip">' + wxIcon(w.daily.weather_code[d]) + ' ' + Math.round(w.daily.temperature_2m_max[d]) + '°/' + Math.round(w.daily.temperature_2m_min[d]) + '° · ' + (w.daily.precipitation_probability_max[d] || 0) + '%</div>' : '';
    const lbl = '<div class="d">' + (d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : dt.toLocaleDateString('en-US', { weekday: 'short' })) + '<small>' + dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + '</small>' + wd + '</div>';
    return { d, html: '<div class="fcday">' + lbl + '<div class="fcrow">' + cells + '</div></div>' };
  });
  const lock = !state.premium;
  const free = rows.filter(r => r.d < 2).map(r => r.html).join(''), paid = rows.filter(r => r.d >= 2).map(r => r.html).join('');
  const bestTxt = best ? '<div class="best">Best window: ' + (best.d === 0 ? 'today' : 'tomorrow') + ' around ' + fmtH(best.h) + '<small>Quiet court' + (w ? ', ' + (best.rain < 30 ? 'dry' : best.rain + '% rain chance') + (best.tmp != null ? ', ' + Math.round(best.tmp) + '°F' : '') : '') + '</small></div>' : '';
  const axis = '<div class="fcax"><span></span><div><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>9 PM</span></div></div>';
  return bestTxt + '<div class="blk"><div class="fc">' + axis + free + '<div class="lock"><div class="fc">' + paid + '</div>' + (lock ? '<div class="veil"><div><b>5-day forecast</b><div class="muted" style="margin:4px 0 8px">Unlock days 3 to 5 with Premium</div><button class="btn primary sm" id="premBtn">Unlock · $3.99/mo</button></div></div>' : '') + '</div></div>' +
    '<div class="muted" style="margin-top:10px">Crowd forecast is modelled from typical hourly patterns until enough real data exists. ' + (wx[c.id] && wx[c.id].error ? 'Weather unavailable right now.' : w ? 'Weather by Open-Meteo. Striped cells = rain likely.' : 'Loading weather…') + '</div></div>';
}
const ringHTML = (r, st) => {
  const C = 2 * Math.PI * 41, pct = r.occ != null ? Math.round(r.occ * 100) : null;
  return '<div class="ring"><svg viewBox="0 0 100 100"><circle class="trk" cx="50" cy="50" r="41"/><circle class="prg" cx="50" cy="50" r="41" stroke="' + ST[st].color + '" stroke-dasharray="' + (r.occ != null ? (C * Math.max(.02, r.occ)).toFixed(1) : 0) + ' ' + C.toFixed(1) + '"/></svg><div class="rv"><b>' + (pct != null ? pct + '%' : '–') + '</b><small>full</small></div></div>';
};
function heroInner(r, st) {
  return ringHTML(r, st) + '<div class="hi"><small>Right now</small><div class="hs" style="color:' + ST[st].color + '">' + ST[st].label + '</div><div class="hd">' + detailLine(r) + '</div><div id="dStat">' + srcBadge(r) + '</div></div>';
}
function renderDetail() {
  const c = byId(state.sel), r = reading(c), st = statusOf(r.occ), fav = state.favs.includes(c.id), alerted = state.alerts.includes(c.id);
  const hasCam = state.track === 'vision' && (c.cam || state.labOv[c.id]);
  const recent = reports.filter(x => x.court === c.id).sort((a, b) => b.ts - a.ts).slice(0, 8);
  const tab = state.tab || 'report', ch = chartHTML(c);
  let body = '';
  if (tab === 'report') {
    body = (hasCam ? '<div class="cam" style="margin-bottom:8px"><canvas id="camMain"></canvas><span class="tag"><i></i>LIVE · ROBOFLOW</span><span class="hud" id="camHud"></span></div><div class="muted" style="margin:0 4px 12px">' + (state.labOv[c.id] ? 'Lab frame. ' : 'Simulated feed. ') + 'Only the player count leaves the camera. No video is stored.</div>' : '') +
      '<div id="boardBox">' + boardHTML(c, r, st) + '</div>' +
      '<div class="tiles"><div class="tile"><small>Players</small><b id="dPlayers">' + (r.count != null ? r.count + '/' + r.cap : '≈' + (r.occ != null ? Math.round(r.occ * r.cap) : '–') + '/' + r.cap) + '</b></div><div class="tile"><small>Wait</small><b id="dWait">' + (waitEst(r) ? '~' + waitEst(r) + ' min' : 'None') + '</b></div><div class="tile"><small>Courts</small><b>' + c.courts + '</b></div><div class="tile"><small>Hours</small><b class="sm">' + esc(c.hours.replace(' - ', '–')) + '</b></div></div>' +
      '<div class="blk"><div class="h2">Busy hours · typical day</div><b>Quietest: ' + ch.best + '</b><div class="lock">' + ch.html + (state.premium ? '' : '<div class="veil"><div><b>Premium analytics</b><div class="muted" style="margin:4px 0 10px">Hourly traffic and trends</div><button class="btn primary sm" id="premBtn">Unlock · $3.99/mo</button></div></div>') + '</div></div>' +
      '<div class="blk"><div class="h2">Amenities</div>' + c.amenities.map(a => '<span class="src" style="display:inline-block;margin:0 6px 6px 0">' + esc(a) + '</span>').join('') + '</div>';
  } else if (tab === 'forecast') body = forecastHTML(c);
  else body = '<div class="blk"><div class="h2">Check-ins</div>' + (recent.length ? recent.map(x => '<div class="rep"><span class="lv" style="background:' + LEVELS[x.level - 1].color + '">' + x.level + '</span><div style="flex:1"><b>' + esc(x.user) + '</b> reported <b>' + LEVELS[x.level - 1].label + '</b>' + (x.via === 'video' ? ' <span class="src vis">🎥 Roboflow</span>' : '') + '</div><span class="muted">' + ago(x.ts) + '</span></div>').join('') : '<div class="muted">No check-ins yet. Be the first.</div>') + '</div>';
  $('#panel').innerHTML = GRAB +
    '<button class="back" id="backBtn">‹ Courts</button>' +
    '<div class="dtitle">' + esc(c.name) + '</div><div class="dsub">' + SP[c.sport].icon + ' ' + SP[c.sport].name + ' · ' + esc(c.address) + '</div>' +
    '<div class="actions"><button class="btn primary" id="ciBtn">Check in</button>' +
    '<button class="rbtn ' + (fav ? 'on' : '') + '" id="favBtn" aria-label="Save court"><span>' + (fav ? '♥' : '♡') + '</span>' + (fav ? 'Saved' : 'Save') + '</button>' +
    '<button class="rbtn ' + (alerted ? 'on' : '') + '" id="alBtn" aria-label="Alert me when open"><span>' + (alerted ? '🔔' : '🔕') + '</span>' + (alerted ? 'Alert on' : 'Alert') + '</button>' +
    '<a class="rbtn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + c.lat + ',' + c.lng + '"><span>↗</span>Directions</a></div>' +
    '<div class="hero" id="hero">' + heroInner(r, st) + '</div>' +
    '<div class="seg full tabs" role="tablist">' + [['report', 'Report'], ['forecast', 'Forecast'], ['checkins', 'Check-ins']].map(t => '<button role="tab" data-tab="' + t[0] + '" class="' + (tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div>' + body;
  if (hasCam && tab === 'report') registerCam($('#camMain'), c.id, true);
}
function updateDetail() {
  const c = byId(state.sel); if (!c) return;
  const r = reading(c), st = statusOf(r.occ), set = (id, h) => { const e = $(id); if (e) e.innerHTML = h; };
  set('#hero', heroInner(r, st)); set('#boardBox', boardHTML(c, r, st));
  set('#dPlayers', r.count != null ? r.count + '/' + r.cap : '≈' + (r.occ != null ? Math.round(r.occ * r.cap) : '–') + '/' + r.cap);
  set('#dWait', waitEst(r) ? '~' + waitEst(r) + ' min' : 'None');
}
const isMobile = () => true; /* the app is the phone layout everywhere; on the web it sits in a device frame */
function openCourt(id) {
  state.sel = +id; state.tab = 'report'; cams.length = 0;
  if (isMobile() && sheet.d === 'peek') sheet.d = 'half';
  go('explore', true); updatePins();
  if (isMobile()) setSheet(sheet.d === 'full' ? 'half' : sheet.d);
  focusCourt(byId(id));
  $('#panel').scrollTop = 0;
}
function closeCourt() { state.sel = null; cams.length = 0; renderPanel(); updatePins(); }
function pinClick(id) { openCourt(id); }

/* ---------- camera canvases (simulated feeds) ---------- */
const cams = [];  // {canvas, id, big}
function registerCam(canvas, id, big) { if (canvas) cams.push({ canvas, id, big }); }
function courtLines(ctx, w, h, c) {
  ctx.fillStyle = '#3c6fa8'; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = 'rgba(255,255,255,.88)'; ctx.lineWidth = Math.max(1, w / 320);
  const k = Math.min(c.courts, 6), cols = k > 3 ? 2 : 1, rows = Math.ceil(k / cols), tw = w / cols, th = h / rows;
  for (let i = 0; i < k; i++) {
    const x = (i % cols) * tw + tw * .04, y = Math.floor(i / cols) * th + th * .08, ww = tw * .92, hh = th * .84;
    ctx.fillStyle = '#2f9a8a'; ctx.fillRect(x, y, ww, hh);
    ctx.strokeRect(x, y, ww, hh);
    ctx.beginPath(); ctx.moveTo(x + ww / 2, y - 2); ctx.lineTo(x + ww / 2, y + hh + 2); ctx.stroke();            /* net */
    ctx.beginPath(); ctx.moveTo(x + ww * .341, y); ctx.lineTo(x + ww * .341, y + hh); ctx.moveTo(x + ww * .659, y); ctx.lineTo(x + ww * .659, y + hh); ctx.stroke(); /* kitchen lines */
    ctx.beginPath(); ctx.moveTo(x, y + hh / 2); ctx.lineTo(x + ww * .341, y + hh / 2); ctx.moveTo(x + ww * .659, y + hh / 2); ctx.lineTo(x + ww, y + hh / 2); ctx.stroke(); /* centre service lines */
  }
}
function drawCam(cm) {
  const cv = cm.canvas; if (!cv.isConnected) return false;
  const c = byId(cm.id), W = cv.clientWidth || 300, H = cv.clientHeight || 190;
  if (cv.width !== W * 2) { cv.width = W * 2; cv.height = H * 2; }
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
  courtLines(ctx, w, h, c);
  let players = [];
  if (state.labOv[c.id]) { const n = state.labOv[c.id].count; const r = rng(c.id); players = Array.from({ length: n }, () => ({ x: .1 + r() * .8, y: .12 + r() * .76, conf: .7 + r() * .27, hue: r() * 360 })); }
  else if (sim[c.id]) players = sim[c.id].players;
  const bw = Math.max(16, w * (cm.big ? .045 : .06)), bh = bw * 1.6;
  ctx.font = Math.max(9, w / (cm.big ? 70 : 36)) + 'px Inter,sans-serif'; ctx.textBaseline = 'bottom';
  players.forEach(p => {
    const x = p.x * w, y = p.y * h;
    ctx.fillStyle = 'hsl(' + p.hue + ',70%,55%)'; ctx.beginPath(); ctx.arc(x, y, bw * .28, 0, 7); ctx.fill();
    ctx.strokeStyle = '#a78bfa'; ctx.lineWidth = 2; ctx.strokeRect(x - bw / 2, y - bh / 2, bw, bh);
    if (cm.big || w > 500) { const t = 'Player ' + p.conf.toFixed(2); const tw = ctx.measureText(t).width + 6; ctx.fillStyle = '#7c3aed'; ctx.fillRect(x - bw / 2, y - bh / 2 - 14, tw, 14); ctx.fillStyle = '#fff'; ctx.fillText(t, x - bw / 2 + 3, y - bh / 2 - 1); }
  });
  const r = reading(c), st = statusOf(r.occ);
  if (cm.big) { const hud = $('#camHud'); if (hud) hud.textContent = (r.count != null ? r.count : '–') + ' players · ' + Math.round((r.occ || 0) * 100) + '% · ' + ST[st].label; }
  else { const e = cv.parentElement.querySelector('.hud'); if (e) e.innerHTML = (r.count != null ? r.count : '–') + ' / ' + r.cap + ' · ' + ST[st].label; }
  return true;
}
let lastT = performance.now();
function frame(t) {
  const dt = Math.min(.1, (t - lastT) / 1000); lastT = t;
  simMove(dt * 4);
  for (let i = cams.length - 1; i >= 0; i--) if (!drawCam(cams[i])) cams.splice(i, 1);
  labFrame();
  requestAnimationFrame(frame);
}

/* ---------- check-in: manual level, or Roboflow counts a 360° video ---------- */
const levelFromOcc = occ => Math.max(1, Math.min(5, 1 + Math.floor(occ * 4.99)));
async function sampleFrames(file, n, onProg) {
  const url = URL.createObjectURL(file), v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('Could not read this video file.')); });
  const dur = isFinite(v.duration) ? v.duration : 0, k = dur ? n : 1, sc = Math.min(1, 1280 / (v.videoWidth || 1280));
  const cv = document.createElement('canvas'); cv.width = Math.round(v.videoWidth * sc); cv.height = Math.round(v.videoHeight * sc);
  const out = [];
  for (let i = 0; i < k; i++) {
    if (dur) await new Promise(res => { v.onseeked = res; v.currentTime = dur * (i + .5) / k; });
    cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height); out.push(cv.toDataURL('image/jpeg', .8).split(',')[1]);
    if (onProg) onProg('Reading frame ' + (i + 1) + ' of ' + k + '…');
  }
  URL.revokeObjectURL(url); return out;
}
function openCheckIn(preId) {
  const c0 = preId ? byId(preId) : null;
  let mode = 'manual', lv = 0, verified = false, vres = null, vfile = null;
  const court = () => c0 || byId($('#ciCourt').value);
  modal('<h3>' + (c0 ? 'Check in · ' + esc(c0.name) : 'Check in') + '</h3><div class="muted">How busy are the courts right now?</div>' +
    (c0 ? '' : '<div class="field" style="margin-top:12px">Court<select id="ciCourt">' + COURTS.map(x => '<option value="' + x.id + '">' + esc(x.name) + '</option>').join('') + '</select></div>') +
    '<div class="seg full" id="ciMode" style="margin:14px 0"><button class="on" data-m="manual">Set it myself</button><button data-m="video">🎥 Roboflow · 360° video</button></div>' +
    '<div id="ciPane"></div>' +
    '<div class="field">How long will you play? (min)<input type="number" id="ciDur" min="0" placeholder="60"></div>' +
    '<div class="field">Comment<input id="ciCom" placeholder="Courts 2 and 3 are free"></div>' +
    '<div class="row"><button class="btn" id="ciCancel">Cancel</button><button class="btn primary" style="flex:1" id="ciSubmit" disabled>Submit check-in</button></div>');
  const sync = () => { $$('#lvls button').forEach(b => b.classList.toggle('on', +b.dataset.lv === lv)); $('#ciSubmit').disabled = !lv; };
  function manualPane() {
    $('#ciPane').innerHTML = '<div class="lvls" id="lvls">' + LEVELS.map(l => '<button data-lv="' + l.n + '">' + paddleSVG(true, l.color, 22) + l.label + '</button>').join('') + '</div>' +
      '<div class="muted" style="margin:-4px 2px 14px">Empty = nobody playing. Full = every court taken and people waiting.</div>';
    sync();
  }
  function videoPane() {
    const c = court();
    $('#ciPane').innerHTML = '<div class="note vio">Film a 360° video from the middle of the courts. Roboflow counts the players, then sets the level from the number of courts and the people on them (4 per court). Only the count is kept, not the video.</div>' +
      '<div class="field">Courts available at this venue<input type="number" id="ciCourts" min="1" max="20" value="' + c.courts + '"></div>' +
      '<div class="field">360° video<input type="file" id="ciVideo" accept="video/*"></div>' +
      '<button class="btn dark block" id="ciRun" disabled>Count players with Roboflow</button><div id="ciRes"></div>';
    vres = null; lv = 0; sync();
    $('#ciVideo').onchange = e => { vfile = e.target.files[0] || null; $('#ciRun').disabled = !vfile; vres = null; lv = 0; $('#ciRes').innerHTML = ''; sync(); };
    $('#ciRun').onclick = async () => {
      const box = $('#ciRes'), btn = $('#ciRun'), k = Math.max(1, +$('#ciCourts').value || 1);
      const live = !!rfKey();
      btn.disabled = true; box.innerHTML = '<div class="note vio" id="ciProg">Reading the video…</div>';
      try {
        const counts = [];
        if (live) {
          const frames = await sampleFrames(vfile, 8, t => { const p = $('#ciProg'); if (p) p.textContent = t; });
          for (let i = 0; i < frames.length; i++) {
            const p = $('#ciProg'); if (p) p.textContent = 'Roboflow is counting players · frame ' + (i + 1) + ' of ' + frames.length + '…';
            const d = await rfInfer({ b64: frames[i] }, PB_MODEL); counts.push(countOf(d.predictions, PB_MODEL, 0.4));
          }
        } else {
          await new Promise(r => setTimeout(r, 1200));
          FRAMES.forEach(f => counts.push(countOf(f.preds, PB_MODEL, 0.4)));
        }
        const sorted = counts.slice().sort((a, b) => a - b), n = sorted[Math.floor(sorted.length / 2)], occ = Math.min(1, n / (k * 4));
        lv = levelFromOcc(occ); vres = { n, k, occ, counts };
        const fake = { courts: k }, rows = boardData(fake, { count: n, cap: k * 4 }), col = LEVELS[lv - 1].color;
        box.innerHTML = '<div class="vres"><div class="vtop"><div><small>Players counted</small><b>' + n + '</b></div><div><small>Courts</small><b>' + k + '</b></div><div><small>Level</small><b style="color:' + col + '">' + LEVELS[lv - 1].label + '</b></div></div>' +
          '<div class="pds" style="margin:10px 0 4px;flex-wrap:wrap">' + rows.rows.map(r => paddleSVG(r > 0, col, 18)).join('') + '</div>' +
          '<div class="muted">' + n + ' players ÷ (' + k + ' courts × 4) = ' + Math.round(occ * 100) + '% full. Frame counts: ' + counts.join(', ') + ' (median used).</div>' + (live ? '' : '<div class="note" style="margin-bottom:0">Demo result: the live Roboflow connection is not switched on yet, so this uses recorded Roboflow detections instead of your video.</div>') + '</div>';
      } catch (err) { box.innerHTML = '<div class="note">' + esc(err.message) + '</div>'; }
      btn.disabled = false; sync();
    };
  }
  const setMode = m => { mode = m; $$('#ciMode button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); lv = 0; if (m === 'manual') manualPane(); else videoPane(); };
  $('#ciMode').onclick = e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.m); };
  $('#ciPane').addEventListener('click', e => { const b = e.target.closest('#lvls button'); if (b) { lv = +b.dataset.lv; sync(); } });
  if ($('#ciCourt')) $('#ciCourt').onchange = () => { if (mode === 'video') videoPane(); };
  $('#ciCancel').onclick = closeModal;
  manualPane();
  if (navigator.geolocation) navigator.geolocation.getCurrentPosition(p => { state.pos = { lat: p.coords.latitude, lng: p.coords.longitude }; verified = dist(court()) < .2; }, () => {}, { timeout: 4000 });
  $('#ciSubmit').onclick = () => {
    const id = court().id, ts = Date.now(), via = mode === 'video' ? 'video' : 'manual';
    state.checkins.unshift({ court: id, level: lv, ts, comment: $('#ciCom').value, dur: +$('#ciDur').value || 0, via });
    reports.push({ court: id, level: lv, ts, user: 'You', via });
    const pts = 10 + (verified ? 5 : 0) + (via === 'video' ? 10 : 0); state.user.points += pts; save(); closeModal();
    toast('+' + pts + ' pts · ' + byId(id).name + ' updated'); refreshAll(); if (state.sel) renderDetail(); if (state.view === 'profile') renderProfile();
  };
}

/* ---------- alerts ---------- */
function renderAlerts() {
  const favs = COURTS.filter(c => state.favs.includes(c.id) || state.alerts.includes(c.id));
  $('#v-alerts').innerHTML = '<div class="page"><h1>Alerts</h1><p class="lead">Get pinged the moment a court you care about goes from Full or Busy to Open. Save a court with ♡ to add it here.</p>' +
    '<div class="card">' + (favs.length ? favs.map(c => { const r = reading(c), on = state.alerts.includes(c.id); return '<div class="tog"><div><b>' + esc(c.name) + '</b><div class="muted">' + pill(statusOf(r.occ)) + '</div></div><button class="sw ' + (on ? 'on' : '') + '" data-alert="' + c.id + '" aria-label="Toggle alert"></button></div>'; }).join('') : '<div class="muted">No saved courts yet. Open a court and tap ♡ Save.</div>') + '</div>' +
    '<div class="row"><button class="btn dark" id="notifBtn">Enable push notifications</button><button class="btn" id="demoAlert">Trigger demo alert</button></div></div>';
}
const lastStatus = {};
function checkAlerts() {
  COURTS.forEach(c => {
    const s = statusOf(reading(c).occ), prev = lastStatus[c.id]; lastStatus[c.id] = s;
    if (prev && prev !== 'available' && prev !== 'unknown' && s === 'available' && state.alerts.includes(c.id)) fireAlert(c);
  });
}
function fireAlert(c) {
  toast('🔔 ' + c.name + ' just opened up'); try { if (window.Notification && Notification.permission === 'granted') new Notification('COURTS', { body: c.name + ' is open now' }); } catch (e) {}
}

/* ---------- profile ---------- */
function renderProfile() {
  const n = state.checkins.length, pts = state.user.points;
  const badges = [['First check-in', '🥇', n >= 1], ['Regular · 5', '🔥', n >= 5], ['Scout · 50 pts', '🧭', pts >= 50], ['Early bird', '🌅', state.checkins.some(k => new Date(k.ts).getHours() < 8)], ['Night owl', '🌙', state.checkins.some(k => new Date(k.ts).getHours() >= 21)]];
  const days = [...Array(7).keys()].map(i => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - i)); const t0 = d.getTime(); return { d, n: state.checkins.filter(k => k.ts >= t0 && k.ts < t0 + 864e5).length, today: i === 6 }; });
  const mx = Math.max(1, ...days.map(x => x.n));
  $('#v-profile').innerHTML = '<div class="page"><div class="phead"><div class="avatar">' + esc(state.user.name.charAt(0).toUpperCase()) + '</div><div><h1>' + esc(state.user.name) + '</h1><p class="lead">Your check-ins power the Community track and calibrate the Vision track. Data stays in this browser in the prototype.</p></div></div>' +
    '<div class="grid2"><div><div class="card"><div class="bigstats"><div><b>' + n + '</b>Check-ins</div><div><b>' + pts + '</b>Points</div><div><b>' + badges.filter(b => b[2]).length + '</b>Trophies</div></div></div>' +
    '<div class="card"><div class="h2">This week</div><div class="week">' + days.map(x => '<div class="' + (x.today ? 'today' : '') + '"><i style="height:' + Math.max(6, x.n / mx * 78) + 'px"></i>' + x.d.toLocaleDateString('en-US', { weekday: 'narrow' }) + '</div>').join('') + '</div></div>' +
    '<div class="card"><div class="h2">My check-ins</div>' + (n ? state.checkins.slice(0, 15).map(k => '<div class="rep"><span class="lv" style="background:' + LEVELS[k.level - 1].color + '">' + k.level + '</span><div style="flex:1"><b>' + esc(byId(k.court).name) + '</b><div class="muted">' + esc(k.comment || LEVELS[k.level - 1].label) + '</div></div><span class="muted">' + ago(k.ts) + '</span></div>').join('') : '<div class="muted">Nothing yet. Tap the blue + to check in.</div>') + '</div></div>' +
    '<div><div class="card"><div class="h2">Trophy case</div><div class="trophies">' + badges.map(b => '<div class="troph ' + (b[2] ? '' : 'off') + '"><span>' + b[1] + '</span>' + b[0] + '</div>').join('') + '</div></div>' +
    '<div class="card"><div class="h2">Plan</div><b>' + (state.premium ? 'Premium (demo)' : 'Free') + '</b><div class="muted" style="margin:4px 0 12px">Premium: busy-hour analytics, predictions, history.</div><button class="btn ' + (state.premium ? '' : 'primary') + ' block" id="premToggle">' + (state.premium ? 'Switch to Free' : 'Unlock Premium · $3.99/mo') + '</button></div>' +
    '<div class="card"><div class="h2">Privacy</div><div class="muted">Camera data is counted, not stored. <a href="#" id="privLink">How COURTS handles data</a></div></div></div></div></div>';
}
function openPrivacy() {
  modal('<h3>Privacy by design</h3><div class="muted">How COURTS treats camera and check-in data. Written against the GDPR principles (lawfulness, purpose limitation, data minimisation, storage limitation, transparency). Not legal advice; have counsel review before any real camera pilot.</div>' +
    '<div style="margin:12px 0;font-size:14px;line-height:1.5"><b>Cameras</b><ul style="margin:4px 0 10px;padding-left:18px"><li>Frames are processed to a <b>player count</b> and discarded. No faces, no identity, no video stored or shown.</li><li>Court operators sign a data-processing agreement and post on-site signage before any camera goes live.</li><li>EU/UK deployments need a DPIA first, since this is systematic monitoring of a public area.</li></ul>' +
    '<b>Check-ins</b><ul style="margin:4px 0 10px;padding-left:18px"><li>Location is used once to verify you are at the court and is not stored.</li><li>Photos are optional; if you attach one, only the count is kept.</li><li>You can export or delete your history from Profile.</li></ul>' +
    '<b>Retention</b><ul style="margin:4px 0;padding-left:18px"><li>Counts are aggregated to hourly averages after 30 days.</li></ul></div><button class="btn primary block" id="privOk">Got it</button>');
  $('#privOk').onclick = closeModal;
}

/* =====================================================================
   VISION LAB  (Roboflow)
   ===================================================================== */
const lab = { mode: 'sample', fi: 0, el: null, w: 640, h: 360, preds: [], conf: .5, courts: 1, per: 10, assign: '1', raw: null, tainted: false, srcUrl: null, auto: false, last: 0, live: false, busy: false, stream: null };
function modelMeta(id) { return MODELS.find(m => m.id === id) || { id, name: id, count: ['player', 'people', 'person', 'tennis-player'] }; }
function countOf(preds, modelId, conf) { const cls = modelMeta(modelId).count; return preds.filter(p => p.confidence >= conf && cls.includes(String(p.class).toLowerCase())).length; }
async function rfInfer(src, model) {
  const key = rfKey(); if (!key) throw new Error('Add a Roboflow API key first.');
  const url = 'https://serverless.roboflow.com/' + (model || state.rf.model) + '?api_key=' + encodeURIComponent(key) + '&confidence=25&overlap=50';
  let res;
  if (src.url) res = await fetch(url + '&image=' + encodeURIComponent(src.url), { method: 'POST' });
  else res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: src.b64 });
  if (!res.ok) throw new Error(res.status === 403 ? 'Roboflow rejected the key (403).' : res.status === 404 ? 'Model not found (404). Check the model id.' : 'Roboflow error ' + res.status);
  return res.json();
}
function loadSample(i) {
  lab.mode = 'sample'; lab.fi = i; stopStream();
  const f = FRAMES[i]; lab.w = f.w; lab.h = f.h; lab.srcUrl = f.url; lab.courts = f.courts; lab.per = SP[f.sport].per; lab.raw = null;
  state.rf.model = f.model; lab.preds = f.preds.slice(); lab.live = false; lab.tainted = false;
  const img = new Image(); img.crossOrigin = 'anonymous';
  img.onload = () => { lab.el = img; renderLabStats(); };
  img.onerror = () => { const i2 = new Image(); i2.onload = () => { lab.el = i2; lab.tainted = true; renderLabStats(); }; i2.onerror = () => { lab.el = null; renderLabStats(); }; i2.src = f.url; };
  img.src = f.url;
  renderLabStats();
}
function stopStream() { if (lab.stream) { lab.stream.getTracks().forEach(t => t.stop()); lab.stream = null; } lab.auto = false; if (lab.el && lab.el.tagName === 'VIDEO') { lab.el.pause(); } }
function useFile(file, kind) {
  stopStream(); lab.preds = []; lab.raw = null; lab.tainted = false; lab.srcUrl = null; lab.live = true;
  const url = URL.createObjectURL(file);
  if (kind === 'image') { const img = new Image(); img.onload = () => { lab.el = img; lab.w = img.naturalWidth; lab.h = img.naturalHeight; renderLabStats(); labRun(); }; img.src = url; lab.mode = 'upload'; }
  else { const v = document.createElement('video'); v.src = url; v.muted = true; v.loop = true; v.playsInline = true; v.onloadedmetadata = () => { lab.w = v.videoWidth; lab.h = v.videoHeight; lab.el = v; v.play(); lab.auto = true; renderLabStats(); }; lab.mode = 'video'; }
}
async function useWebcam() {
  try { stopStream(); const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); lab.stream = s; const v = document.createElement('video'); v.srcObject = s; v.muted = true; v.playsInline = true; await v.play(); lab.el = v; lab.w = v.videoWidth; lab.h = v.videoHeight; lab.mode = 'webcam'; lab.live = true; lab.preds = []; lab.auto = true; renderLabStats(); }
  catch (e) { toast('Camera not available: ' + e.message); }
}
async function labRun() {
  if (lab.busy) return;
  if (lab.mode === 'sample' && !rfKey()) { lab.preds = FRAMES[lab.fi].preds.slice(); lab.raw = { recorded: true, model: FRAMES[lab.fi].model, image: { width: lab.w, height: lab.h }, predictions: FRAMES[lab.fi].preds }; lab.live = false; renderLabStats(); toast('Showing recorded Roboflow output. Add a key to run live.'); return; }
  if (!rfKey()) { toast('Add your Roboflow key above to run live inference.'); return; }
  if (!lab.el) { toast('Pick a frame first.'); return; }
  lab.busy = true; const btn = $('#labRun'); if (btn) btn.textContent = 'Running…';
  try {
    let src;
    if (lab.mode === 'sample' && lab.tainted) src = { url: lab.srcUrl };
    else { const cv = document.createElement('canvas'); const sc = Math.min(1, 960 / lab.w); cv.width = lab.w * sc; cv.height = lab.h * sc; cv.getContext('2d').drawImage(lab.el, 0, 0, cv.width, cv.height); src = { b64: cv.toDataURL('image/jpeg', .8).split(',')[1], sc }; }
    const d = await rfInfer(src), k = src.sc ? 1 / src.sc : 1;
    lab.preds = d.predictions.map(p => ({ ...p, x: p.x * k, y: p.y * k, width: p.width * k, height: p.height * k }));
    lab.raw = d; lab.live = true;
  } catch (e) { toast(e.message); }
  lab.busy = false; if ($('#labRun')) $('#labRun').textContent = 'Run Roboflow'; renderLabStats();
}
function labCounts() { const n = countOf(lab.preds, state.rf.model, lab.conf), k = lab.courts * lab.per, occ = Math.min(1, n / k); return { n, k, occ, st: statusOf(occ), wait: waitEst({ occ, count: n, cap: k }) }; }
function renderLabStats() {
  const s = labCounts(), set = (id, h) => { const e = $(id); if (e) e.innerHTML = h; };
  set('#plFrame', lab.mode === 'sample' ? 'Sample photo' : lab.mode === 'webcam' ? 'Webcam' : lab.mode === 'video' ? 'Video' : 'Image'); set('#plFrameS', lab.w + '×' + lab.h);
  set('#plModel', esc(modelMeta(state.rf.model).name)); set('#plModelS', lab.live ? 'live inference' : 'recorded output');
  set('#plCount', s.n + ' player' + (s.n === 1 ? '' : 's')); set('#plCountS', 'conf ≥ ' + lab.conf.toFixed(2));
  set('#plOcc', Math.round(s.occ * 100) + '% of ' + s.k); set('#plOccS', s.wait ? '~' + s.wait + ' min wait' : 'no wait');
  set('#plStat', pill(s.st)); set('#labBig', '<b style="font-size:38px;letter-spacing:-.03em">' + s.n + '</b> players · ' + pill(s.st));
  set('#confV', lab.conf.toFixed(2)); const j = $('#labJson'); if (j) j.textContent = JSON.stringify(lab.raw ? { ...lab.raw, predictions: lab.raw.predictions.slice(0, 6).concat(lab.raw.predictions.length > 6 ? ['… +' + (lab.raw.predictions.length - 6) + ' more'] : []) } : { note: 'Run Roboflow to see the raw response' }, null, 1);
}
const BOXCOL = { player: '#a78bfa', people: '#a78bfa', person: '#a78bfa', 'tennis-player': '#a78bfa', ref: '#94a3b8', hoop: '#fb923c', court: '#38bdf8' };
function labFrame() {
  const cv = $('#labCanvas'); if (!cv) return;
  const W = cv.clientWidth || 640, H = Math.round(W * lab.h / lab.w); if (cv.width !== W * 2 || cv.height !== H * 2) { cv.width = W * 2; cv.height = H * 2; cv.style.height = H + 'px'; }
  const ctx = cv.getContext('2d'), sc = cv.width / lab.w; ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, cv.width, cv.height);
  const ready = lab.el && (lab.el.tagName !== 'VIDEO' || lab.el.readyState >= 2) && (lab.el.complete !== false);
  if (ready) { try { ctx.drawImage(lab.el, 0, 0, cv.width, cv.height); } catch (e) {} } else { ctx.fillStyle = '#94a3b8'; ctx.font = '26px Inter'; ctx.fillText(lab.mode === 'sample' ? 'Loading frame…' : 'Pick a source', 30, 50); }
  const counted = modelMeta(state.rf.model).count;
  lab.preds.filter(p => p.confidence >= lab.conf || !counted.includes(String(p.class).toLowerCase())).forEach(p => {
    const cl = String(p.class).toLowerCase(), isP = counted.includes(cl), x = (p.x - p.width / 2) * sc, y = (p.y - p.height / 2) * sc, w = p.width * sc, h = p.height * sc;
    if (isP && state.anon && ready) { ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); if ('filter' in ctx) { ctx.filter = 'blur(14px)'; try { ctx.drawImage(lab.el, 0, 0, cv.width, cv.height); } catch (e) {} } else { ctx.fillStyle = 'rgba(30,30,50,.9)'; ctx.fillRect(x, y, w, h); } ctx.restore(); }
    ctx.strokeStyle = BOXCOL[cl] || '#fff'; ctx.lineWidth = isP ? 3 : 2; if (!isP) ctx.setLineDash([10, 8]); ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
    if (isP || cl === 'ref') { const t = p.class + ' ' + p.confidence.toFixed(2); ctx.font = '600 ' + Math.max(18, cv.width / 48) + 'px Inter'; const tw = ctx.measureText(t).width + 10, th = Math.max(22, cv.width / 40); ctx.fillStyle = BOXCOL[cl] || '#fff'; ctx.fillRect(x, y - th, tw, th); ctx.fillStyle = '#0b1220'; ctx.textBaseline = 'middle'; ctx.fillText(t, x + 5, y - th / 2); ctx.textBaseline = 'alphabetic'; }
  });
  if (lab.auto && !lab.busy && rfKey() && performance.now() - lab.last > 2500) { lab.last = performance.now(); labRun(); }
  if (lab.auto && !rfKey() && lab.el && lab.el.tagName === 'VIDEO') { /* video plays; add key to analyse */ }
  if (performance.now() % 500 < 40) renderLabStats();
}
function renderLab() {
  const v = $('#v-lab');
  v.innerHTML = '<div class="page"><h1>Cams &amp; Vision Lab</h1><p class="lead">This is how COURTS will read a real camera over a court. A frame goes to a Roboflow model, players are detected, counted against court capacity, and the result drives the map. Everything below runs on real Roboflow output; the camera wall further down is simulated until a camera is connected.</p>' +
    '<div class="pipe"><div class="st"><small>1 · Camera</small><b id="plFrame"></b><span class="muted" id="plFrameS"></span></div><div class="st"><small>2 · Roboflow model</small><b id="plModel"></b><span class="muted" id="plModelS"></span></div><div class="st"><small>3 · Players</small><b id="plCount"></b><span class="muted" id="plCountS"></span></div><div class="st"><small>4 · Occupancy</small><b id="plOcc"></b><span class="muted" id="plOccS"></span></div><div class="st"><small>5 · Map status</small><b id="plStat"></b><span class="muted">pushed to app</span></div></div>' +
    '<div class="grid2"><div><div class="card"><div class="row" style="margin-bottom:10px"><div id="labBig"></div></div><canvas id="labCanvas" class="labcanvas"></canvas>' +
    '<div class="h2">Source</div><div class="chips" id="srcChips"><button class="chip" data-src="sample">Sample photos</button><button class="chip" data-src="upload">Upload image</button><button class="chip" data-src="video">Upload video</button><button class="chip" data-src="webcam">Webcam</button></div>' +
    '<div class="thumbs" id="thumbs">' + FRAMES.map((f, i) => '<img src="' + f.url + '" data-fi="' + i + '" alt="' + esc(f.label) + '" title="' + esc(f.label) + '" class="' + (i === lab.fi && lab.mode === 'sample' ? 'on' : '') + '">').join('') + '</div>' +
    '<input type="file" id="fImg" accept="image/*" class="hidden"><input type="file" id="fVid" accept="video/*" class="hidden">' +
    '<div class="row" style="margin-top:10px"><button class="btn primary" id="labRun">Run Roboflow</button><label class="row" style="gap:6px;font-size:13px;font-weight:600"><span class="sw ' + (state.anon ? 'on' : '') + '" id="anonSw" role="switch"></span>Anonymise players</label></div>' +
    '<details style="margin-top:10px"><summary class="muted" style="cursor:pointer">Raw Roboflow response</summary><pre class="json" id="labJson"></pre></details></div></div>' +
    '<div><div class="card"><div class="h2" style="margin-top:0">Connect Roboflow</div>' +
    '<div class="field">Model<select id="rfModel">' + MODELS.map(m => '<option value="' + m.id + '" ' + (m.id === state.rf.model ? 'selected' : '') + '>' + esc(m.name) + '</option>').join('') + '</select></div>' +
    '<div class="field">Model id (custom)<input id="rfModelId" value="' + esc(state.rf.model) + '"></div>' +
    '<div class="field">Roboflow API / publishable key<input id="rfKey" type="password" placeholder="Paste key to run live" value="' + esc(state.rf.key) + '"></div>' +
    '<div class="note vio">No key? Sample photos still show real Roboflow output we recorded. With a key, “Run Roboflow” calls the model live, including on your own photos, videos and webcam.</div>' +
    '<div class="field">Confidence ≥ <span id="confV"></span><input id="conf" type="range" min="0.2" max="0.95" step="0.01" value="' + lab.conf + '"></div>' +
    '<div class="row"><div class="field" style="flex:1">Courts in view<input id="labCourts" type="number" min="1" value="' + lab.courts + '"></div><div class="field" style="flex:1">Players per court<input id="labPer" type="number" min="1" value="' + lab.per + '"></div></div></div>' +
    '<div class="card"><div class="h2" style="margin-top:0">Publish to the map</div><div class="field">Court this camera watches<select id="labAssign">' + COURTS.map(c => '<option value="' + c.id + '" ' + (+lab.assign === c.id ? 'selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select></div><button class="btn dark block" id="labPub">Send reading to map</button><div class="muted" style="margin-top:6px">In production this happens automatically every few seconds per camera.</div></div></div></div>' +
    '<div class="h2">Camera wall · simulated until real cameras are connected</div><div class="row" style="margin-bottom:8px"><span class="muted">Demo clock</span><input type="range" id="demoClock" min="6" max="22" step="0.5" value="' + Math.round(nowHour() * 2) / 2 + '" style="flex:1;max-width:320px"><b id="demoClockV"></b><button class="btn sm" id="demoLive">Live time</button></div>' +
    '<div class="wall" id="wall">' + COURTS.filter(c => c.cam).map(c => '<div class="cam" data-open="' + c.id + '"><canvas></canvas><span class="tag"><i></i>LIVE</span><span class="nm">' + esc(c.name) + '</span><span class="hud"></span></div>').join('') + '</div></div>';
  cams.length = 0; $$('#wall .cam').forEach((d, i) => registerCam($('canvas', d), COURTS.filter(c => c.cam)[i].id, false));
  const dc = () => { const h = nowHour(); $('#demoClockV').textContent = (Math.floor(h) % 12 || 12) + ':' + String(Math.round((h % 1) * 60)).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); }; dc();
  $('#demoClock').oninput = e => { state.demoHour = +e.target.value; dc(); seedReports(); COURTS.filter(c => c.cam).forEach(c => simStep(c, true)); refreshAll(); };
  $('#demoLive').onclick = () => { state.demoHour = null; $('#demoClock').value = nowHour(); dc(); seedReports(); COURTS.filter(c => c.cam).forEach(c => simStep(c, true)); refreshAll(); };
  $('#thumbs').onclick = e => { const i = e.target.dataset.fi; if (i == null) return; loadSample(+i); $$('#thumbs img').forEach(im => im.classList.toggle('on', im.dataset.fi === i)); $('#rfModel').value = state.rf.model; $('#rfModelId').value = state.rf.model; $('#labCourts').value = lab.courts; $('#labPer').value = lab.per; };
  $('#srcChips').onclick = e => { const s = e.target.dataset.src; if (!s) return; if (s === 'sample') loadSample(lab.fi); if (s === 'upload') $('#fImg').click(); if (s === 'video') $('#fVid').click(); if (s === 'webcam') useWebcam(); };
  $('#fImg').onchange = e => e.target.files[0] && useFile(e.target.files[0], 'image');
  $('#fVid').onchange = e => e.target.files[0] && useFile(e.target.files[0], 'video');
  $('#labRun').onclick = labRun;
  $('#anonSw').onclick = e => { state.anon = !state.anon; e.currentTarget.classList.toggle('on', state.anon); };
  $('#rfModel').onchange = e => { state.rf.model = e.target.value; $('#rfModelId').value = state.rf.model; save(); renderLabStats(); };
  $('#rfModelId').onchange = e => { state.rf.model = e.target.value.trim(); save(); renderLabStats(); };
  $('#rfKey').onchange = e => { state.rf.key = e.target.value.trim(); save(); toast(state.rf.key ? 'Key saved in this browser' : 'Key cleared'); };
  $('#conf').oninput = e => { lab.conf = +e.target.value; renderLabStats(); };
  $('#labCourts').oninput = e => { lab.courts = Math.max(1, +e.target.value || 1); renderLabStats(); };
  $('#labPer').oninput = e => { lab.per = Math.max(1, +e.target.value || 1); renderLabStats(); };
  $('#labAssign').onchange = e => { lab.assign = e.target.value; };
  $('#labPub').onclick = () => { const id = +$('#labAssign').value, s = labCounts(), c = byId(id); state.labOv[id] = { count: Math.round(s.n * (cap(c) / s.k)), ts: Date.now() }; toast(c.name + ' now reads ' + state.labOv[id].count + '/' + cap(c) + ' from camera'); refreshAll(); };
  if (!lab.el) loadSample(lab.fi); else renderLabStats();
}

/* ---------- navigation / refresh ---------- */
const ICONS = {
  explore: '<path d="M1 6v16l7-4 8 4 7-4V2l-7 4-8-4-7 4z"/><path d="M8 2v16M16 6v16"/>',
  lab: '<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/>',
  alerts: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  profile: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'
};
const svgIc = k => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[k] + '</svg>';
function navItems() { return [['explore', 'Courts'], ...(state.track === 'vision' ? [['lab', 'Cams']] : []), ['alerts', 'Alerts'], ['profile', 'You']]; }
function renderNav() {
  const items = navItems();
  $('#navtop').innerHTML = items.map(i => '<button data-view="' + i[0] + '" class="' + (state.view === i[0] ? 'on' : '') + '">' + i[1] + '</button>').join('');
  const tabs = items.map(i => '<button class="tabb ' + (state.view === i[0] ? 'on' : '') + '" data-view="' + i[0] + '" aria-label="' + i[1] + '">' + svgIc(i[0]) + i[1] + '</button>');
  tabs.splice(Math.floor(items.length / 2), 0, '<button class="rec" id="fabCi" aria-label="Check in"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>');
  $('#navbot').innerHTML = tabs.join('');
  $$('#trackSeg button').forEach(b => { b.classList.toggle('on', b.dataset.track === state.track); b.setAttribute('aria-pressed', b.dataset.track === state.track); });
  document.body.dataset.track = state.track;
  const lg = $('#legend'); if (lg && !lg.querySelector('.lgn')) lg.insertAdjacentHTML('beforeend', '<span class="lgn muted"></span>'); if (lg) lg.querySelector('.lgn').textContent = state.track === 'vision' ? 'Pin = players seen' : 'Pin = crowd level 1–5';
}
function go(view, keepSel) {
  if (view === 'lab' && state.track !== 'vision') view = 'explore';
  state.view = view; if (view !== 'explore' && !keepSel) { /* keep selection */ }
  $$('.view').forEach(v => v.classList.toggle('hidden', v.id !== 'v-' + view));
  cams.length = 0;
  if (view === 'explore') { renderPanel(); applySheet(false); setTimeout(() => map && map.invalidateSize(), 50); }
  if (view === 'lab') renderLab();
  if (view === 'alerts') renderAlerts();
  if (view === 'profile') renderProfile();
  renderNav();
}
function setTrack(t) {
  state.track = t; save(); if (t !== 'vision' && state.view === 'lab') state.view = 'explore';
  const u = new URL(location.href); u.searchParams.set('track', t); history.replaceState(null, '', u);
  go(state.view); updatePins(); toast(t === 'vision' ? 'Vision track: camera + Roboflow' : 'Community track: player check-ins');
}
function refreshAll() { updatePins(); if (state.view === 'explore') refreshCards(); if (state.view === 'alerts') renderAlerts(); checkAlerts(); }

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const t = e.target;
  let el;
  if ((el = t.closest('[data-fav]'))) { e.stopPropagation(); const id = +el.dataset.fav; state.favs = state.favs.includes(id) ? state.favs.filter(x => x !== id) : [...state.favs, id]; save(); refreshCards(); return; }
  if ((el = t.closest('[data-open]'))) { openCourt(el.dataset.open); return; }
  if ((el = t.closest('#fabCi'))) { openCheckIn(); return; }
  if ((el = t.closest('#trackSeg button'))) { setTrack(el.dataset.track); return; }
  if ((el = t.closest('[data-view]'))) { go(el.dataset.view); return; }
  if ((el = t.closest('[data-tab]'))) { state.tab = el.dataset.tab; cams.length = 0; renderDetail(); $('#panel').scrollTop = 0; return; }
  if ((el = t.closest('[data-status]'))) { state.status = el.dataset.status; renderPanel(); updatePins(); return; }
  if ((el = t.closest('[data-alert]'))) { const id = +el.dataset.alert; state.alerts = state.alerts.includes(id) ? state.alerts.filter(x => x !== id) : [...state.alerts, id]; save(); renderAlerts(); return; }
  switch ((t.closest('[id]') || {}).id) {
    case 'topCi': openCheckIn(); break;
    case 'backBtn': closeCourt(); break;
    case 'fabCi': openCheckIn(); break;
    case 'ciBtn': openCheckIn(state.sel); break;
    case 'favBtn': { const id = state.sel; state.favs = state.favs.includes(id) ? state.favs.filter(x => x !== id) : [...state.favs, id]; save(); renderDetail(); break; }
    case 'alBtn': { const id = state.sel; state.alerts = state.alerts.includes(id) ? state.alerts.filter(x => x !== id) : [...state.alerts, id]; if (state.alerts.includes(id) && !state.favs.includes(id)) state.favs.push(id); save(); renderDetail(); toast(state.alerts.includes(id) ? 'You will be alerted when it opens' : 'Alert removed'); break; }
    case 'premBtn': case 'premToggle': state.premium = !state.premium; save(); if (state.view === 'profile') renderProfile(); else renderDetail(); toast(state.premium ? 'Premium unlocked (demo, no charge)' : 'Back to Free'); break;
    case 'locBtn': navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => { state.pos = { lat: p.coords.latitude, lng: p.coords.longitude }; map.flyTo([state.pos.lat, state.pos.lng], 13); refreshCards(); }, () => toast('Location blocked. Showing San Francisco.')) : toast('Location unavailable'); break;
    case 'fitBtn': fitAll(); break;
    case 'notifBtn': window.Notification ? Notification.requestPermission().then(p => toast('Notifications ' + p)) : toast('Notifications not supported here'); break;
    case 'demoAlert': fireAlert(COURTS[0]); break;
    case 'privLink': e.preventDefault(); openPrivacy(); break;
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-open]')) openCourt(e.target.dataset.open); });
document.addEventListener('input', e => { if (e.target.id === 'q') { state.q = e.target.value; refreshCards(); updatePins(); } });


/* ---------- bottom-sheet drag (mobile) ---------- */
let drag = null;
document.addEventListener('pointerdown', e => {
  const g = e.target.closest('.grab'); if (!g || !isMobile()) return;
  const p = $('#panel'); drag = { y: e.clientY, h: p.offsetHeight, moved: false, ly: e.clientY, lt: Date.now(), v: 0 };
  try { g.setPointerCapture(e.pointerId); } catch (err) {} p.style.transition = 'none';
});
document.addEventListener('pointermove', e => {
  if (!drag) return; const hs = sheetHeights();
  if (Math.abs(e.clientY - drag.y) > 4) drag.moved = true;
  const now = Date.now(); drag.v = (e.clientY - drag.ly) / Math.max(1, now - drag.lt); drag.ly = e.clientY; drag.lt = now;
  $('#panel').style.height = Math.max(hs.peek - 30, Math.min(hs.full, drag.h + (drag.y - e.clientY))) + 'px';
});
function endDrag() {
  if (!drag) return; const hs = sheetHeights(), cur = $('#panel').offsetHeight; let t;
  if (!drag.moved) t = sheet.d === 'peek' ? 'half' : sheet.d === 'half' ? 'full' : 'half';
  else { const proj = cur - drag.v * 140; t = Object.keys(hs).sort((a, b) => Math.abs(hs[a] - proj) - Math.abs(hs[b] - proj))[0]; }
  drag = null; setSheet(t);
}
document.addEventListener('pointerup', endDrag); document.addEventListener('pointercancel', endDrag);
document.addEventListener('focusin', e => { if (e.target.id === 'q' && isMobile() && sheet.d === 'peek') setSheet('half'); });
window.addEventListener('resize', () => { applySheet(false); if (map) map.invalidateSize(); });

/* ---------- boot ---------- */
function boot() {
  seedReports(); simInit(); initMap(); go('explore');
  setInterval(() => { COURTS.filter(c => c.cam).forEach(c => simStep(c)); refreshAll(); }, 4000);
  setInterval(seedReports, 5 * 60000);
  requestAnimationFrame(frame);
  Object.keys(sim).forEach(id => lastStatus[id] = statusOf(reading(byId(id)).occ));
}
boot();
window.COURTS_APP = { state, reading, lab };
})();

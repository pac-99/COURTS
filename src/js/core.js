/* COURTS core: helpers, constants, state, small shared UI (toast, modal). */
(function () {
'use strict';
const App = window.App = {};
const CFG = window.COURTS_CONFIG || {};

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('courts.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('courts.' + k, JSON.stringify(v)); } catch (e) {} }
};

/* ---------- status model ---------- */
/* Venue status: green-to-red gradient. */
const ST = {
  available: { label: 'Open', color: 'var(--green)', tint: '#e0f5ea', ink: '#0d7a4b' },
  busy: { label: 'Busy', color: 'var(--amber)', tint: '#fff1d6', ink: '#a15c00' },
  full: { label: 'Full', color: 'var(--red)', tint: '#ffe5e3', ink: '#c5221a' },
  unknown: { label: 'No data', color: 'var(--grey)', tint: '#eef1f5', ink: '#5d6b7e' }
};
/* Check-in levels: same gradient, 5 steps. occ = share of player capacity. */
const LEVELS = [
  { n: 1, label: 'Empty', occ: 0.05, color: '#16a34a' },
  { n: 2, label: 'Light', occ: 0.28, color: '#84cc16' },
  { n: 3, label: 'Moderate', occ: 0.55, color: '#f59e0b' },
  { n: 4, label: 'Busy', occ: 0.8, color: '#f97316' },
  { n: 5, label: 'Full', occ: 0.97, color: '#dc2626' }
];
const PLAYERS_PER_COURT = 4;
const statusOf = occ => occ == null ? 'unknown' : occ < .4 ? 'available' : occ < .85 ? 'busy' : 'full';
const levelFromOcc = occ => Math.max(1, Math.min(5, 1 + Math.floor(occ * 4.99)));

/* ---------- state ---------- */
const VENUES = window.VENUES || []; /* mutated in place when the OpenStreetMap list loads */
const state = {
  view: 'explore', tab: 'report', status: 'all', q: '', sel: null, pos: null,
  favs: store.get('favs', []),
  checkins: store.get('checkins', []), user: store.get('user', { name: 'Guest player', points: 0 })
};
const save = () => ['favs', 'checkins', 'user'].forEach(k => store.set(k, state[k]));
const byId = id => VENUES.find(c => c.id === String(id));
const capOf = c => c.courts * PLAYERS_PER_COURT;
const DEFAULT_CENTER = [37.7749, -122.4194];

/* ---------- time + typical-day model (used for busy hours and forecast until real history exists) ---------- */
const nowHour = () => new Date().getHours() + new Date().getMinutes() / 60;
function hourFactor(h) {
  const pts = [[0, .02], [6, .1], [8, .35], [12, .45], [15, .5], [17, .85], [19, 1], [21, .5], [23, .08], [24, .02]];
  h = ((h % 24) + 24) % 24;
  for (let i = 1; i < pts.length; i++) if (h <= pts[i][0]) { const [a, fa] = pts[i - 1], [b, fb] = pts[i]; return fa + (fb - fa) * (h - a) / (b - a); }
  return .02;
}
const typicalOcc = (c, h, dow) => Math.min(1, hourFactor(h) * (c.pop || 1) * (dow === 0 || dow === 6 ? 1.25 : 1));
const fmtH = h => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');
const ago = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
function dist(c) {
  const p = state.pos || (App.center && App.center()) || { lat: DEFAULT_CENTER[0], lng: DEFAULT_CENTER[1] };
  const R = 6371, dLat = (c.lat - p.lat) * Math.PI / 180, dLng = (c.lng - p.lng) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(p.lat * Math.PI / 180) * Math.cos(c.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a)) * 0.621371;
}

/* ---------- toast + modal ---------- */
function toast(msg) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; $('#toasts').appendChild(d); setTimeout(() => d.remove(), 3400); }
function modal(html) {
  const m = $('#modal'); m.innerHTML = '<div class="modal"><div class="sheet"><div class="grabber"></div>' + html + '</div></div>';
  $('.modal', m).addEventListener('click', e => { if (e.target.classList.contains('modal')) closeModal(); });
}
const closeModal = () => { $('#modal').innerHTML = ''; };

/* ---------- icons ---------- */
const PB_ICON = '<svg class="ppi" viewBox="0 0 40 40" aria-hidden="true"><g transform="rotate(-32 17 20)"><rect x="14.6" y="24" width="4.8" height="13" rx="2.4" fill="#0849b4"/><rect x="6" y="2" width="22" height="25" rx="8.5" fill="#0a63f0"/><rect x="9" y="5" width="16" height="19" rx="6" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/></g><circle cx="30" cy="29" r="7.5" fill="#d7f23a" stroke="#a9c20f" stroke-width="1.3"/><circle cx="27.5" cy="26.5" r="1.2" fill="#8da30a"/><circle cx="32" cy="26.5" r="1.2" fill="#8da30a"/><circle cx="30" cy="30" r="1.2" fill="#8da30a"/><circle cx="26.8" cy="31" r="1.2" fill="#8da30a"/><circle cx="33" cy="31.5" r="1.2" fill="#8da30a"/></svg>';
const paddleSVG = (on, col, w) => {
  const dot = on ? '#fff' : '#d3dbe8', o = on ? ' opacity=".85"' : '', d = (x, y) => '<circle cx="' + x + '" cy="' + y + '" r="1.3" fill="' + dot + '"' + o + '/>';
  return '<svg class="pd' + (on ? ' on' : '') + '" width="' + w + '" height="' + Math.round(w * 1.55) + '" viewBox="0 0 24 37" aria-hidden="true"><rect x="9.8" y="23" width="4.4" height="12.5" rx="2.2" fill="' + (on ? col : '#cdd6e4') + '"/><rect x="3" y="1.5" width="18" height="23" rx="7" fill="' + (on ? col : '#fff') + '" stroke="' + (on ? col : '#c3cddd') + '" stroke-width="2"/>' + d(9, 8) + d(15, 8) + d(9, 13) + d(15, 13) + d(9, 18) + d(15, 18) + '</svg>';
};
const pill = st => '<span class="pill" style="background:' + ST[st].tint + ';color:' + ST[st].ink + '"><i style="background:' + ST[st].color + '"></i>' + ST[st].label + '</span>';

Object.assign(App, { CFG, $, $$, esc, store, ST, LEVELS, PLAYERS_PER_COURT, statusOf, levelFromOcc, VENUES, state, save, byId, capOf, DEFAULT_CENTER,
  nowHour, hourFactor, typicalOcc, fmtH, ago, dist, toast, modal, closeModal, PB_ICON, paddleSVG, pill });
})();

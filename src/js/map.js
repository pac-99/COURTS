/* COURTS map: Leaflet map, pins, filters and the Apple Maps-style bottom sheet. */
(function () {
'use strict';
const A = window.App, { $, state, LEVELS, VENUES, statusOf, DEFAULT_CENTER } = A;

function matches(c) {
  if (state.status !== 'all' && statusOf(A.reading(c).occ) !== state.status) return false;
  if (state.q) { const q = state.q.toLowerCase(); if (!(c.name + ' ' + c.address).toLowerCase().includes(q)) return false; }
  return true;
}

/* ---------- map + pins ---------- */
let map; const markers = {};
function initMap() {
  map = L.map('map', { zoomControl: false, attributionControl: false }).setView(DEFAULT_CENTER, 11);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.control.attribution({ position: 'topright', prefix: false }).addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
  addMarkers(); fitAll();
  let t; map.on('moveend', () => { clearTimeout(t); t = setTimeout(() => { if (!state.pos && state.view === 'explore' && !state.sel) A.refreshCards(); }, 400); });
}
function addMarkers() {
  if (!map) return;
  VENUES.forEach(c => { if (!markers[c.id]) markers[c.id] = L.marker([c.lat, c.lng], { icon: pinIcon(c).icon() }).addTo(map).on('click', () => A.openCourt(c.id)); });
}
function pinIcon(c) {
  const r = A.reading(c), st = statusOf(r.occ);
  const lbl = r.count != null ? r.count : r.occ == null ? '?' : LEVELS[Math.min(4, Math.floor(r.occ * 5))].n;
  const html = '<div class="pin s-' + st + (state.sel === c.id ? ' sel' : '') + '"><span>' + lbl + '</span></div>';
  return { html, icon: () => L.divIcon({ className: '', html, iconSize: [34, 42], iconAnchor: [17, 42] }) };
}
function updatePins() {
  if (!map) return;
  VENUES.forEach(c => {
    const m = markers[c.id]; if (!m) return;
    const pi = pinIcon(c); if (m._html !== pi.html) { m._html = pi.html; m.setIcon(pi.icon()); }
    const vis = matches(c);
    if (vis && !map.hasLayer(m)) m.addTo(map);
    if (!vis && map.hasLayer(m)) map.removeLayer(m);
  });
}

/* ---------- bottom sheet ---------- */
const sheet = { d: 'half' };
function sheetHeights() { const H = ($('#v-explore') && $('#v-explore').clientHeight) || 600; return { peek: 176, half: Math.round(H * .5), full: H - 6 }; }
function applySheet(anim) {
  const p = $('#panel'); if (!p) return;
  p.style.transition = anim ? 'height .3s cubic-bezier(.2,.8,.2,1)' : 'none';
  p.style.height = sheetHeights()[sheet.d] + 'px';
  p.classList.toggle('peek', sheet.d === 'peek'); p.classList.toggle('full', sheet.d === 'full');
}
function setSheet(d, anim = true) { sheet.d = d; applySheet(anim); }
function mapPad() { const hs = sheetHeights(); return { paddingTopLeft: [28, 36], paddingBottomRight: [28, Math.min(hs[sheet.d], hs.half) + 16] }; }
function fitAll() { const v = VENUES.filter(matches).sort((a, b) => A.dist(a) - A.dist(b)).slice(0, 12); if (v.length && map) map.fitBounds(L.latLngBounds(v.map(c => [c.lat, c.lng])), { ...mapPad(), maxZoom: 14 }); }
function focusCourt(c) {
  if (!map) return;
  const z = Math.max(map.getZoom(), 14), p = map.project([c.lat, c.lng], z), hs = sheetHeights();
  map.flyTo(map.unproject(p.add(L.point(0, Math.min(hs[sheet.d], hs.half) / 2)), z), z, { duration: .6 });
}
function locate() {
  if (!navigator.geolocation) return A.toast('Location unavailable');
  navigator.geolocation.getCurrentPosition(p => { state.pos = { lat: p.coords.latitude, lng: p.coords.longitude }; map.flyTo([state.pos.lat, state.pos.lng], 13); A.refreshCards(); }, () => A.toast('Location blocked. Showing San Francisco.'));
}

/* drag the sheet by its handle */
let drag = null;
document.addEventListener('pointerdown', e => {
  const g = e.target.closest('.grab'); if (!g) return;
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
document.addEventListener('focusin', e => { if (e.target.id === 'q' && sheet.d === 'peek') setSheet('half'); });
window.addEventListener('resize', () => { applySheet(false); if (map) map.invalidateSize(); });

A.center = () => { if (!map) return null; const c = map.getCenter(); return { lat: c.lat, lng: c.lng }; };
Object.assign(A, { matches, initMap, addMarkers, updatePins, sheet, applySheet, setSheet, fitAll, focusCourt, locate, invalidateMap: () => map && map.invalidateSize() });
})();

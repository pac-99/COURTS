/* COURTS venue loader: real pickleball courts for California and Utah from OpenStreetMap (sport=pickleball).
   Runs in the player's browser, cached for 7 days. If it fails, the built-in venues stay. */
(function () {
'use strict';
const A = window.App, { VENUES, store, state, toast } = A;
const ENDPOINTS = ['https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass-api.de/api/interpreter']; /* public mirrors; each one is tried until one answers */
/* small bounding boxes (south, west, north, east): light queries the shared server accepts. Covers Utah and California (a few border areas of neighbouring states fall inside). */
const TILES = [[36.9, -114.2, 42.1, -108.9], [32.4, -124.6, 35.0, -114.0], [35.0, -124.6, 37.6, -117.5], [37.6, -124.6, 39.8, -118.0], [39.8, -124.6, 42.1, -119.5], [35.0, -117.5, 39.8, -114.0], [37.6, -118.0, 39.8, -117.5]];
const q = t => '[out:json][timeout:40];nwr["sport"~"pickleball"](' + t.join(',') + ');out center tags;';
const TTL = 7 * 24 * 3600e3;

function toVenue(e) {
  const t = e.tags || {}, lat = e.lat != null ? e.lat : e.center && e.center.lat, lng = e.lon != null ? e.lon : e.center && e.center.lon;
  if (lat == null || lng == null) return null;
  const courts = parseInt(t.courts, 10) || parseInt(t.capacity, 10) || 1; /* OSM often has no court count: 1 until a player or the owner corrects it */
  const city = t['addr:city'] || '', street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  return { id: e.type[0] + e.id, name: t.name || (t.operator ? t.operator + ' pickleball courts' : 'Pickleball courts'), address: [street, city].filter(Boolean).join(', ') || 'California / Utah',
    lat, lng, courts: Math.min(courts, 40), hours: t.opening_hours || '', amenities: [], pop: 1, osm: true, named: !!t.name };
}
function merge(list) {
  const near = (a, b) => Math.abs(a.lat - b.lat) < .0015 && Math.abs(a.lng - b.lng) < .0015;
  const seeds = VENUES.filter(v => !v.osm), have = new Set(VENUES.map(v => v.id)); let n = 0;
  list.forEach(v => { if (have.has(v.id) || seeds.some(s => near(s, v))) return; VENUES.push(v); have.add(v.id); n++; });
  return n;
}
function apply(list, quiet) {
  const n = merge(list); A.addMarkers(); A.refreshAll(); if (!state.sel && state.view === 'explore') A.renderPanel(); A.fitAll();
  if (!quiet) toast(VENUES.length + ' pickleball courts loaded');
  return n;
}
let good = null;
async function fetchTile(t) {
  let last, errs = [];
  for (const url of (good ? [good, ...ENDPOINTS.filter(u => u !== good)] : ENDPOINTS)) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q(t)) });
      const text = await r.text();
      if (text.trim().startsWith('<')) { const m = text.match(/Error<\/strong>:\s*([^<]+)/); throw new Error(m ? m[1].trim().slice(0, 90) : 'server returned an error page (' + r.status + ')'); }
      if (!r.ok) throw new Error('server answered ' + r.status);
      const j = JSON.parse(text); if (j.remark && !j.elements.length) throw new Error(j.remark.slice(0, 90));
      good = url; return j.elements.map(toVenue).filter(Boolean);
    } catch (e) { last = e; errs.push(new URL(url).hostname.split('.').slice(-2, -1)[0] + ': ' + e.message); }
  }
  throw new Error(errs.join(' | ').slice(0, 220) || 'network blocked');
}
A.osm = { status: 'loading', msg: 'Loading courts from OpenStreetMap…' };
const setStatus = (status, msg) => { A.osm = { status, msg }; const h = A.$('#osmStatus'); if (h) { h.textContent = msg; h.className = 'hint osm ' + status; } };
async function load(force) {
  const cache = store.get('osm', null);
  if (!force && cache && cache.list && cache.list.length) { apply(cache.list, true); setStatus('ok', VENUES.length + ' courts · from OpenStreetMap'); if (Date.now() - cache.ts < TTL) return; }
  setStatus('loading', 'Loading courts from OpenStreetMap…');
  const all = []; let failed = 0, err = '';
  for (let i = 0; i < TILES.length; i++) {
    try { const l = await fetchTile(TILES[i]); all.push(...l); apply(l, true); setStatus('loading', 'Loading courts… ' + VENUES.length + ' so far'); }
    catch (e) { failed++; err = e.message; }
  }
  const seen = new Set(), list = all.filter(v => !seen.has(v.id) && seen.add(v.id));
  if (list.length && !failed) store.set('osm', { ts: Date.now(), list });
  if (failed && !list.length) setStatus('error', 'Could not load courts: ' + err + '. Tap to retry.');
  else if (failed) setStatus('error', VENUES.length + ' courts so far. ' + failed + ' of ' + TILES.length + ' areas failed: ' + err + '. Tap to retry.');
  else setStatus('ok', VENUES.length + ' courts · from OpenStreetMap');
}
document.addEventListener('click', e => { if (e.target.closest('#osmStatus.error')) load(true); });
A.loadOsm = load; A.toVenue = toVenue;
})();

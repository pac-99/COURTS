/* COURTS venue loader: real pickleball courts for California and Utah from OpenStreetMap (sport=pickleball).
   Runs in the player's browser, cached for 7 days. If it fails, the built-in venues stay. */
(function () {
'use strict';
const A = window.App, { VENUES, store, state, toast } = A;
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const q = iso => '[out:json][timeout:60];area["ISO3166-2"="' + iso + '"]->.a;nwr["sport"~"pickleball"](area.a);out center tags;';
const STATES = ['US-UT', 'US-CA'];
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
async function fetchState(iso) {
  let last;
  for (const url of ENDPOINTS) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q(iso)) });
      if (!r.ok) throw new Error('server answered ' + r.status);
      const j = await r.json(); if (j.remark && !j.elements.length) throw new Error(j.remark.slice(0, 80));
      return j.elements.map(toVenue).filter(Boolean);
    } catch (e) { last = e; }
  }
  throw new Error((last && last.message) || 'network blocked');
}
A.osm = { status: 'loading', msg: 'Loading courts from OpenStreetMap…' };
const setStatus = (status, msg) => { A.osm = { status, msg }; const h = A.$('#osmStatus'); if (h) { h.textContent = msg; h.className = 'hint osm ' + status; } };
async function load(force) {
  const cache = store.get('osm', null);
  if (!force && cache && cache.list && cache.list.length) { apply(cache.list, true); setStatus('ok', VENUES.length + ' courts · from OpenStreetMap'); if (Date.now() - cache.ts < TTL) return; }
  setStatus('loading', 'Loading courts from OpenStreetMap…');
  const results = await Promise.allSettled(STATES.map(fetchState));
  const list = results.filter(r => r.status === 'fulfilled').flatMap(r => r.value), failed = results.filter(r => r.status === 'rejected');
  if (list.length) { store.set('osm', { ts: Date.now(), list }); apply(list, true); }
  if (failed.length && !list.length) setStatus('error', 'Could not load courts: ' + failed[0].reason.message + '. Tap to retry.');
  else if (failed.length) setStatus('error', VENUES.length + ' courts. One state failed to load: ' + failed[0].reason.message + '. Tap to retry.');
  else setStatus('ok', VENUES.length + ' courts · from OpenStreetMap');
}
document.addEventListener('click', e => { if (e.target.closest('#osmStatus.error')) load(true); });
A.loadOsm = load; A.toVenue = toVenue;
})();

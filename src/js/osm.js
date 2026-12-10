/* COURTS venue loader: real pickleball courts for California and Utah from OpenStreetMap (sport=pickleball).
   Runs in the player's browser, cached for 7 days. If it fails, the built-in venues stay. */
(function () {
'use strict';
const A = window.App, { VENUES, store, state, toast } = A;
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const QUERY = '[out:json][timeout:90];(area["ISO3166-2"="US-CA"];area["ISO3166-2"="US-UT"];)->.a;nwr["sport"~"pickleball"](area.a);out center tags;';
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
async function fetchOsm() {
  let last;
  for (const url of ENDPOINTS) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(QUERY) });
      if (!r.ok) throw new Error('overpass ' + r.status);
      return (await r.json()).elements.map(toVenue).filter(Boolean);
    } catch (e) { last = e; }
  }
  throw last;
}
async function load() {
  const cache = store.get('osm', null);
  if (cache && cache.list && cache.list.length) apply(cache.list, true);
  if (cache && Date.now() - cache.ts < TTL) return;
  try { const list = await fetchOsm(); store.set('osm', { ts: Date.now(), list }); apply(list, false); }
  catch (e) { if (!cache) toast('Could not load more courts right now'); }
}
A.loadOsm = load; A.toVenue = toVenue;
})();

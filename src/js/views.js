/* COURTS views: list, court page, forecast, alerts, profile, navigation. */
(function () {
'use strict';
const A = window.App, { $, $$, esc, state, ST, LEVELS, VENUES, byId, statusOf, pill, paddleSVG, PB_ICON, typicalOcc, hourFactor, nowHour, fmtH, ago, dist, toast, modal, closeModal, save } = A;

const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const playersTxt = r => r.count != null ? r.count + '<i>/' + r.cap + '</i>' : r.occ != null ? '≈' + Math.round(r.occ * r.cap) + '<i>/' + r.cap + '</i>' : '–';
const playersShort = r => r.count != null ? r.count + '/' + r.cap : r.occ != null ? '≈' + Math.round(r.occ * r.cap) + '/' + r.cap : '–/' + r.cap;
function detailLine(r) {
  const base = r.count != null ? r.count + ' of ' + r.cap + ' players' : r.occ != null ? '≈ ' + Math.round(r.occ * r.cap) + ' of ' + r.cap + ' players' : 'No check-ins yet';
  const w = A.waitEst(r); return base + (w ? ' · ~' + w + ' min wait' : '');
}
const toggle = (key, id) => { const l = state[key]; state[key] = l.includes(id) ? l.filter(x => x !== id) : [...l, id]; save(); };

/* ---------- list ---------- */
function sparkHTML(c) {
  const h0 = Math.floor(nowHour()); let out = '';
  for (let i = 0; i < 10 && h0 + i <= 22; i++) { const v = typicalOcc(c, h0 + i, new Date().getDay()); out += '<i style="height:' + Math.max(14, v * 100) + '%;background:' + ST[statusOf(v)].color + '"></i>'; }
  return '<div class="spark" title="Typical, next hours">' + out + '</div>';
}
function stripHTML(c, r, st) {
  const d = A.courtsBoard(c, r);
  if (!d) return '<div class="pdrow"><span class="muted">No data yet</span></div>';
  return '<div class="pdrow"><div class="pds">' + d.rows.map(k => paddleSVG(k > 0, ST[st].color, 15)).join('') + '</div><span>' + d.free + ' of ' + plural(c.courts, 'court') + ' free</span></div>';
}
function cardHTML(c) {
  const r = A.reading(c), st = statusOf(r.occ), fav = state.favs.includes(c.id), wt = A.waitEst(r);
  return '<article class="court" tabindex="0" data-open="' + c.id + '" aria-label="' + esc(c.name) + ', ' + ST[st].label + '">' +
    '<div class="chead"><div class="av">' + PB_ICON + '</div><div class="ct"><div class="nm">' + esc(c.name) + '</div><div class="sub">Pickleball · ' + plural(c.courts, 'court') + ' · ' + dist(c).toFixed(1) + ' mi</div></div>' + pill(st) + '</div>' +
    '<div class="stats3"><div><small>Players</small><b>' + playersTxt(r) + '</b></div><div><small>Wait</small><b class="t">' + (r.occ == null ? '–' : wt ? '~' + wt + ' min' : 'None') + '</b></div><div><small>Typical next hours</small>' + sparkHTML(c) + '</div></div>' +
    stripHTML(c, r, st) +
    '<div class="cfoot">' + A.srcBadge(r) + '<button class="fav ' + (fav ? 'on' : '') + '" data-fav="' + c.id + '" aria-label="' + (fav ? 'Remove from' : 'Add to') + ' favorites">' + (fav ? '♥' : '♡') + '</button></div></article>';
}
const sorted = () => VENUES.filter(A.matches).sort((a, b) => dist(a) - dist(b));
const EMPTY = '<div class="card muted">No courts match those filters.</div>';
const GRAB = '<div class="grab" aria-label="Drag to resize"><i></i></div>';

function renderPanel() {
  if (state.sel) return renderDetail();
  const list = sorted(), favs = VENUES.filter(c => state.favs.includes(c.id));
  $('#panel').innerHTML = GRAB +
    '<div class="h1">Pickleball nearby</div>' +
    '<div class="hint">Open now, busy, or full. Updated by player check-ins.</div>' +
    '<div class="search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="q" type="search" aria-label="Search courts" placeholder="Search pickleball courts" value="' + esc(state.q) + '"></div>' +
    '<div class="seg full" role="group" aria-label="Status filter">' + ['all', 'available', 'busy', 'full'].map(s => '<button class="' + (state.status === s ? 'on' : '') + '" data-status="' + s + '">' + (s === 'all' ? 'Any' : ST[s].label) + '</button>').join('') + '</div>' +
    (favs.length ? '<div class="h2 big">Saved</div><div id="favs">' + favs.map(cardHTML).join('') + '</div>' : '') +
    '<div class="h2 big" style="margin-top:20px">Nearby · ' + list.length + '</div><div id="cards">' + (list.map(cardHTML).join('') || EMPTY) + '</div>';
}
function refreshCards() {
  if (state.sel) return updateDetail();
  const c = $('#cards'); if (!c) return;
  const list = sorted(); c.innerHTML = list.map(cardHTML).join('') || EMPTY;
  const f = $('#favs'); if (f) f.innerHTML = VENUES.filter(x => state.favs.includes(x.id)).map(cardHTML).join('');
}

/* ---------- court page ---------- */
function boardHTML(c, r) {
  const d = A.courtsBoard(c, r);
  if (!d) return '<div class="blk"><div class="h2">Courts</div><div class="muted">No data yet. Be the first to check in.</div></div>';
  return '<div class="blk" id="board"><div class="bhead"><div><small>Courts free</small><b>' + d.free + '<i>/' + c.courts + '</i></b></div><div class="bkey"><span class="kd" style="background:var(--green)"></span>Open <span class="kd" style="background:var(--red)"></span>Busy</div></div>' +
    '<div class="ctiles">' + d.rows.map((k, i) => '<div class="ctile ' + (k > 0 ? 'bz' : 'op') + '">' + paddleSVG(true, k > 0 ? 'var(--red)' : 'var(--green)', 18) + '<b>Court ' + (i + 1) + '</b><span>' + (k > 0 ? 'Busy' : 'Open') + '</span></div>').join('') + '</div></div>';
}
function chartHTML(c) {
  const d = []; for (let h = 6; h <= 22; h++) d.push({ h, v: Math.min(1, hourFactor(h) * (c.pop || 1)) });
  const nh = Math.floor(nowHour()), best = d.filter(x => x.h >= 8 && x.h <= 20).sort((a, b) => a.v - b.v)[0];
  const bars = d.map(x => '<i class="' + (x.v < .4 ? 'l0' : x.v < .75 ? 'l1' : 'l2') + (x.h === nh ? ' now' : '') + '" style="height:' + Math.max(4, x.v * 100) + '%" title="' + fmtH(x.h) + '"></i>').join('');
  return { best: fmtH(best.h), html: '<div class="chart">' + bars + '</div><div class="chartx"><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>10 PM</span></div>' };
}
const ringHTML = (r, st) => {
  const C = 2 * Math.PI * 41, pct = r.occ != null ? Math.round(r.occ * 100) : null;
  return '<div class="ring"><svg viewBox="0 0 100 100"><circle class="trk" cx="50" cy="50" r="41"/><circle class="prg" cx="50" cy="50" r="41" stroke="' + ST[st].color + '" stroke-dasharray="' + (r.occ != null ? (C * Math.max(.02, r.occ)).toFixed(1) : 0) + ' ' + C.toFixed(1) + '"/></svg><div class="rv"><b>' + (pct != null ? pct + '%' : '–') + '</b><small>full</small></div></div>';
};
const heroInner = (r, st) => ringHTML(r, st) + '<div class="hi"><small>Right now</small><div class="hs" style="color:' + ST[st].color + '">' + ST[st].label + '</div><div class="hd">' + detailLine(r) + '</div><div>' + A.srcBadge(r) + '</div></div>';

/* weather: Open-Meteo, free, no key */
const wx = {};
async function fetchWx(c) {
  if (wx[c.id]) return; wx[c.id] = { loading: true };
  try {
    const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + c.lat + '&longitude=' + c.lng + '&hourly=temperature_2m,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&temperature_unit=fahrenheit&timezone=auto&forecast_days=5');
    if (!r.ok) throw new Error('wx'); wx[c.id] = await r.json();
  } catch (e) { wx[c.id] = { error: true }; }
  if (state.sel === c.id && state.tab === 'forecast') renderDetail();
}
const wxIcon = k => k == null ? '' : k === 0 ? '☀️' : k <= 3 ? '⛅' : k < 50 ? '🌫️' : k < 70 ? '🌧️' : k < 80 ? '❄️' : k < 90 ? '🌦️' : '⛈️';
function forecastHTML(c) {
  fetchWx(c); const w = wx[c.id] && wx[c.id].hourly ? wx[c.id] : null, now = new Date(), nh = Math.floor(nowHour());
  const hrs = [...Array(16).keys()].map(i => i + 6); let best = null;
  const days = [...Array(5).keys()].map(d => {
    const dt = new Date(now.getTime() + d * 864e5), dow = dt.getDay();
    const cells = hrs.map(h => {
      const v = typicalOcc(c, h, dow), rain = w ? (w.hourly.precipitation_probability[d * 24 + h] || 0) : 0, tmp = w ? w.hourly.temperature_2m[d * 24 + h] : null, past = d === 0 && h < nh;
      if (!past && d < 2 && h >= 7 && h <= 20) { const sc = v + rain / 100 * .8 + (tmp != null && (tmp < 45 || tmp > 95) ? .3 : 0); if (!best || sc < best.sc) best = { sc, d, h, rain, tmp }; }
      return '<i class="' + (past ? 'past ' : '') + (d === 0 && h === nh ? 'nowc ' : '') + (rain >= 50 ? 'wet' : '') + '" style="background-color:' + ST[statusOf(v)].color + '" title="' + fmtH(h) + ' · typically ' + Math.round(v * 100) + '% full' + (w ? ' · ' + rain + '% rain' : '') + '"></i>';
    }).join('');
    const wd = w ? '<div class="wxchip">' + wxIcon(w.daily.weather_code[d]) + ' ' + Math.round(w.daily.temperature_2m_max[d]) + '°/' + Math.round(w.daily.temperature_2m_min[d]) + '° · ' + (w.daily.precipitation_probability_max[d] || 0) + '%</div>' : '';
    return '<div class="fcday"><div class="d">' + (d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : dt.toLocaleDateString('en-US', { weekday: 'short' })) + '<small>' + dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + '</small>' + wd + '</div><div class="fcrow">' + cells + '</div></div>';
  });
  const bestTxt = best ? '<div class="best">Best window: ' + (best.d === 0 ? 'today' : 'tomorrow') + ' around ' + fmtH(best.h) + '<small>Typically quiet' + (w ? ', ' + (best.rain < 30 ? 'dry' : best.rain + '% rain chance') + (best.tmp != null ? ', ' + Math.round(best.tmp) + '°F' : '') : '') + '</small></div>' : '';
  return bestTxt + '<div class="blk"><div class="fc"><div class="fcax"><span></span><div><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>9 PM</span></div></div>' + days.join('') + '</div>' +
    '<div class="muted" style="margin-top:10px">Crowd forecast is a typical-day model, not real history yet. ' + (wx[c.id] && wx[c.id].error ? 'Weather unavailable right now.' : w ? 'Weather by Open-Meteo. Striped cells = rain likely.' : 'Loading weather…') + '</div></div>';
}

function renderDetail() {
  const c = byId(state.sel), r = A.reading(c), st = statusOf(r.occ), fav = state.favs.includes(c.id), alerted = state.alerts.includes(c.id), tab = state.tab || 'report';
  let body;
  if (tab === 'report') {
    const ch = chartHTML(c);
    body = '<div id="boardBox">' + boardHTML(c, r) + '</div>' +
      '<div class="tiles"><div class="tile"><small>Players</small><b id="dPlayers">' + playersShort(r) + '</b></div><div class="tile"><small>Wait</small><b id="dWait">' + (A.waitEst(r) ? '~' + A.waitEst(r) + ' min' : 'None') + '</b></div><div class="tile"><small>Courts</small><b>' + c.courts + '</b></div><div class="tile"><small>Hours</small><b class="sm">' + esc((c.hours || '–').replace(' - ', '–')) + '</b></div></div>' +
      '<div class="blk"><div class="h2">Busy hours · typical day</div><b>Quietest: ' + ch.best + '</b>' + ch.html + '</div>' +
      ((c.amenities || []).length ? '<div class="blk"><div class="h2">Amenities</div>' + c.amenities.map(a => '<span class="src" style="display:inline-block;margin:0 6px 6px 0">' + esc(a) + '</span>').join('') + '</div>' : '');
  } else if (tab === 'forecast') body = forecastHTML(c);
  else {
    const recent = A.reportsFor(c.id).slice(0, 8);
    body = '<div class="blk"><div class="h2">Check-ins</div>' + (recent.length ? recent.map(x => '<div class="rep"><span class="lv" style="background:' + LEVELS[x.level - 1].color + '">' + x.level + '</span><div style="flex:1"><b>' + esc(x.user) + '</b> reported <b>' + LEVELS[x.level - 1].label + '</b>' + (x.via === 'video' ? ' <span class="src vis">🎥 Roboflow</span>' : '') + '</div><span class="muted">' + ago(x.ts) + '</span></div>').join('') : '<div class="muted">No check-ins yet. Be the first.</div>') + '</div>';
  }
  $('#panel').innerHTML = GRAB + '<button class="back" id="backBtn">‹ Courts</button>' +
    '<div class="dtitle">' + esc(c.name) + '</div><div class="dsub">' + PB_ICON + ' Pickleball · ' + esc(c.address) + '</div>' +
    '<div class="actions"><button class="btn primary" id="ciBtn">Check in</button>' +
    '<button class="rbtn ' + (fav ? 'on' : '') + '" id="favBtn" aria-label="Save court"><span>' + (fav ? '♥' : '♡') + '</span>' + (fav ? 'Saved' : 'Save') + '</button>' +
    '<button class="rbtn ' + (alerted ? 'on' : '') + '" id="alBtn" aria-label="Alert me when open"><span>' + (alerted ? '🔔' : '🔕') + '</span>' + (alerted ? 'Alert on' : 'Alert') + '</button>' +
    '<a class="rbtn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + c.lat + ',' + c.lng + '"><span>↗</span>Directions</a></div>' +
    '<div class="hero" id="hero">' + heroInner(r, st) + '</div>' +
    '<div class="seg full tabs" role="tablist">' + [['report', 'Report'], ['forecast', 'Forecast'], ['checkins', 'Check-ins']].map(t => '<button role="tab" data-tab="' + t[0] + '" class="' + (tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div>' + body;
}
function updateDetail() { /* live refresh without losing scroll position */
  const c = byId(state.sel); if (!c) return;
  const r = A.reading(c), st = statusOf(r.occ), set = (id, h) => { const e = $(id); if (e) e.innerHTML = h; };
  set('#hero', heroInner(r, st)); set('#boardBox', boardHTML(c, r)); set('#dPlayers', playersShort(r)); set('#dWait', A.waitEst(r) ? '~' + A.waitEst(r) + ' min' : 'None');
}
function openCourt(id) {
  state.sel = +id; state.tab = 'report';
  if (A.sheet.d === 'peek') A.sheet.d = 'half';
  go('explore'); A.updatePins();
  A.setSheet(A.sheet.d === 'full' ? 'half' : A.sheet.d); A.focusCourt(byId(id));
  $('#panel').scrollTop = 0;
}
function closeCourt() { state.sel = null; renderPanel(); A.updatePins(); }

/* ---------- alerts ---------- */
function renderAlerts() {
  const list = VENUES.filter(c => state.favs.includes(c.id) || state.alerts.includes(c.id));
  $('#v-alerts').innerHTML = '<div class="page"><h1>Alerts</h1><p class="lead">Get pinged the moment a court you care about goes from Full or Busy to Open. Save a court with ♡ to add it here.</p>' +
    '<div class="card">' + (list.length ? list.map(c => { const on = state.alerts.includes(c.id); return '<div class="tog"><div><b>' + esc(c.name) + '</b><div class="muted">' + pill(statusOf(A.reading(c).occ)) + '</div></div><button class="sw ' + (on ? 'on' : '') + '" data-alert="' + c.id + '" aria-label="Toggle alert"></button></div>'; }).join('') : '<div class="muted">No saved courts yet. Open a court and tap ♡ Save.</div>') + '</div>' +
    '<div class="row"><button class="btn dark" id="notifBtn">Enable notifications</button></div></div>';
}
const lastStatus = {};
function fireAlert(c) { toast('🔔 ' + c.name + ' just opened up'); try { if (window.Notification && Notification.permission === 'granted') new Notification('COURTS', { body: c.name + ' is open now' }); } catch (e) {} }
function checkAlerts() {
  VENUES.forEach(c => {
    const s = statusOf(A.reading(c).occ), prev = lastStatus[c.id]; lastStatus[c.id] = s;
    if (prev && prev !== 'available' && prev !== 'unknown' && s === 'available' && state.alerts.includes(c.id)) fireAlert(c);
  });
}

/* ---------- profile ---------- */
function renderProfile() {
  const n = state.checkins.length, pts = state.user.points;
  const badges = [['First check-in', '🥇', n >= 1], ['Regular · 5', '🔥', n >= 5], ['Scout · 50 pts', '🧭', pts >= 50], ['Early bird', '🌅', state.checkins.some(k => new Date(k.ts).getHours() < 8)], ['Night owl', '🌙', state.checkins.some(k => new Date(k.ts).getHours() >= 21)]];
  const days = [...Array(7).keys()].map(i => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - i)); const t0 = d.getTime(); return { d, n: state.checkins.filter(k => k.ts >= t0 && k.ts < t0 + 864e5).length, today: i === 6 }; });
  const mx = Math.max(1, ...days.map(x => x.n));
  $('#v-profile').innerHTML = '<div class="page"><div class="phead"><div class="avatar">' + esc(state.user.name.charAt(0).toUpperCase()) + '</div><div><h1>' + esc(state.user.name) + '</h1><p class="lead">Your check-ins tell other players which courts are open. Your history is stored in this browser.</p></div></div>' +
    '<div class="grid2"><div><div class="card"><div class="bigstats"><div><b>' + n + '</b>Check-ins</div><div><b>' + pts + '</b>Points</div><div><b>' + badges.filter(b => b[2]).length + '</b>Trophies</div></div></div>' +
    '<div class="card"><div class="h2">This week</div><div class="week">' + days.map(x => '<div class="' + (x.today ? 'today' : '') + '"><i style="height:' + Math.max(6, x.n / mx * 78) + 'px"></i>' + x.d.toLocaleDateString('en-US', { weekday: 'narrow' }) + '</div>').join('') + '</div></div>' +
    '<div class="card"><div class="h2">My check-ins</div>' + (n ? state.checkins.slice(0, 15).map(k => '<div class="rep"><span class="lv" style="background:' + LEVELS[k.level - 1].color + '">' + k.level + '</span><div style="flex:1"><b>' + esc((byId(k.court) || { name: 'Court' }).name) + '</b><div class="muted">' + esc(k.comment || LEVELS[k.level - 1].label) + '</div></div><span class="muted">' + ago(k.ts) + '</span></div>').join('') : '<div class="muted">Nothing yet. Tap the blue + to check in.</div>') + '</div></div>' +
    '<div><div class="card"><div class="h2">Trophy case</div><div class="trophies">' + badges.map(b => '<div class="troph ' + (b[2] ? '' : 'off') + '"><span>' + b[1] + '</span>' + b[0] + '</div>').join('') + '</div></div>' +
    '<div class="card"><div class="h2">Privacy</div><div class="muted">A check-in stores the court, the level you chose and the time. No name, no account. <a href="#" id="privLink">Details</a></div></div></div></div></div>';
}
function openPrivacy() {
  modal('<h3>What COURTS stores</h3><div style="margin:12px 0;font-size:14px;line-height:1.5"><b>Check-ins</b><ul style="margin:4px 0 10px;padding-left:18px"><li>Court, level (1 to 5), optional play time and comment, and the time.</li><li>No name or account. Your own history is kept in this browser only.</li><li>Your location is used once to check you are at the court. It is not stored.</li></ul>' +
    '<b>360° video check-ins</b><ul style="margin:4px 0 10px;padding-left:18px"><li>Video frames are sent to Roboflow only to count players. Only the count is kept, not the video.</li></ul>' +
    '<b>Cameras</b><ul style="margin:4px 0;padding-left:18px"><li>No real cameras are connected yet. Any camera reading shown is a labelled demo.</li></ul></div><button class="btn primary block" id="privOk">Got it</button>');
  $('#privOk').onclick = closeModal;
}

/* ---------- navigation ---------- */
const ICONS = {
  explore: '<path d="M1 6v16l7-4 8 4 7-4V2l-7 4-8-4-7 4z"/><path d="M8 2v16M16 6v16"/>',
  alerts: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  profile: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'
};
const svgIc = k => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[k] + '</svg>';
function renderNav() {
  const items = [['explore', 'Courts'], ['alerts', 'Alerts'], ['profile', 'You']];
  const tabs = items.map(i => '<button class="tabb ' + (state.view === i[0] ? 'on' : '') + '" data-view="' + i[0] + '" aria-label="' + i[1] + '">' + svgIc(i[0]) + i[1] + '</button>');
  tabs.splice(1, 0, '<button class="rec" id="fabCi" aria-label="Check in"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>');
  $('#navbot').innerHTML = tabs.join('');
}
function go(view) {
  state.view = view;
  $$('.view').forEach(v => v.classList.toggle('hidden', v.id !== 'v-' + view));
  if (view === 'explore') { renderPanel(); A.applySheet(false); setTimeout(A.invalidateMap, 50); }
  if (view === 'alerts') renderAlerts();
  if (view === 'profile') renderProfile();
  renderNav();
}
function refreshAll() { A.updatePins(); if (state.view === 'explore') refreshCards(); if (state.view === 'alerts') renderAlerts(); checkAlerts(); }
const primeAlerts = () => VENUES.forEach(c => { lastStatus[c.id] = statusOf(A.reading(c).occ); });

Object.assign(A, { renderPanel, refreshCards, renderDetail, updateDetail, openCourt, closeCourt, renderAlerts, renderProfile, openPrivacy, fireAlert, go, refreshAll, primeAlerts, toggle });
})();

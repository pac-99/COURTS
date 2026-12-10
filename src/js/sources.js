/* COURTS sources: where a venue's busy level comes from.
   1. Shared player check-ins (Supabase), last 2 hours, weighted by recency.
   2. Demo camera (simulated, labelled Demo) for venues listed in config.demoCameraVenues. Real data always wins over it.
   3. Nothing: "No reports yet". */
(function () {
'use strict';
const A = window.App, { CFG, state, LEVELS, VENUES, capOf, hourFactor, nowHour, statusOf, byId, ago } = A;

/* ---------- shared check-ins ---------- */
let reports = []; // {court, level, ts, user, via, local?}
const SHARED = !!(CFG.supabaseUrl && CFG.supabaseKey);
const headers = () => ({ apikey: CFG.supabaseKey, Authorization: 'Bearer ' + CFG.supabaseKey, 'Content-Type': 'application/json' });

function pull() {
  if (!SHARED) return Promise.resolve();
  const since = new Date(Date.now() - 48 * 3600e3).toISOString();
  return fetch(CFG.supabaseUrl + '/rest/v1/checkins?select=court_id,level,via,created_at&created_at=gte.' + since + '&order=created_at.desc&limit=1000', { headers: headers() })
    .then(r => { if (!r.ok) throw new Error('pull'); return r.json(); })
    .then(rows => {
      reports = rows.map(k => ({ court: String(k.court_id), level: k.level, ts: new Date(k.created_at).getTime(), user: 'Player', via: k.via }));
      A.refreshAll();
    })
    .catch(() => {});
}
function submit(k) {
  reports.push({ court: k.court, level: k.level, ts: k.ts, user: 'You', via: k.via, local: true }); /* shown at once; replaced by the shared copy on the next pull */
  if (!SHARED) return;
  fetch(CFG.supabaseUrl + '/rest/v1/checkins', {
    method: 'POST', headers: Object.assign(headers(), { Prefer: 'return=minimal' }),
    body: JSON.stringify({ court_id: String(k.court), level: k.level, via: k.via, minutes: k.dur >= 5 ? Math.min(480, k.dur) : null, comment: (k.comment || '').slice(0, 140) || null })
  }).then(r => { if (r.ok) { reports = reports.filter(x => !x.local); pull(); } }).catch(() => {});
}
const reportsFor = id => reports.filter(r => r.court === id).sort((a, b) => b.ts - a.ts);

function checkinOcc(c) {
  const now = Date.now(); let w = 0, s = 0, n = 0, last = 0;
  reportsFor(c.id).forEach(r => {
    const age = (now - r.ts) / 60000; if (age > 120) return;
    const wt = Math.exp(-age / 35);
    w += wt; s += wt * LEVELS[r.level - 1].occ; n++; last = Math.max(last, r.ts);
  });
  return n ? { occ: s / w, n, ts: last } : null;
}

/* ---------- demo camera (simulated) ---------- */
const demo = {};
const isDemoCam = c => (CFG.demoCameraVenues || []).includes(c.id);
function demoStep(c, snap) {
  const d = demo[c.id] || (demo[c.id] = { count: 0, ts: 0 });
  const target = Math.max(0, Math.min(Math.round(capOf(c) * 1.1), Math.round(capOf(c) * hourFactor(nowHour()) * (c.pop || 1) * (0.85 + 0.3 * Math.random()))));
  d.count = snap ? target : d.count < target ? d.count + 1 + (Math.random() < .3) : d.count > target ? d.count - 1 - (Math.random() < .3) : d.count;
  d.count = Math.max(0, d.count); d.ts = Date.now();
}
VENUES.filter(isDemoCam).forEach(c => demoStep(c, true));
const tickDemo = () => VENUES.filter(isDemoCam).forEach(c => demoStep(c));

/* ---------- unified reading ---------- */
function reading(c) {
  const cap = capOf(c), k = checkinOcc(c);
  if (k) return { src: 'checkins', occ: k.occ, n: k.n, ts: k.ts, cap, count: null };
  if (isDemoCam(c) && demo[c.id]) { const d = demo[c.id]; return { src: 'demo', count: d.count, occ: Math.min(1, d.count / cap), ts: d.ts, cap }; }
  return { src: 'none', occ: null, cap, count: null };
}
function srcBadge(r) {
  if (r.src === 'demo') return '<span class="src demo">📷 Demo camera · not live</span>';
  if (r.src === 'checkins') return '<span class="src">👥 ' + r.n + ' check-in' + (r.n > 1 ? 's' : '') + ' · ' + ago(r.ts) + '</span>';
  return '<span class="src">No check-ins yet</span>';
}
function waitEst(r) { if (r.occ == null || r.occ < .85) return 0; return Math.max(5, Math.round(((r.count != null ? r.count : r.occ * r.cap) - r.cap * .8) * 4)); }

/* per-court layout: players fill courts in order, 4 per court (an estimate; real positions are never shown) */
function courtsBoard(c, r) {
  const n = r.count != null ? r.count : r.occ != null ? Math.round(r.occ * r.cap) : null;
  if (n == null) return null;
  let left = n; const rows = [];
  for (let i = 0; i < c.courts; i++) { const k = Math.min(A.PLAYERS_PER_COURT, left); left -= k; rows.push(k); }
  const inUse = rows.filter(k => k > 0).length;
  return { n, rows, inUse, free: c.courts - inUse, waiting: left };
}

Object.assign(A, { pull, submit, reportsFor, reading, srcBadge, waitEst, courtsBoard, tickDemo, hasDemo: VENUES.some(isDemoCam) });
})();

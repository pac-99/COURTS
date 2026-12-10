/* COURTS check-in: set the level yourself, or let Roboflow count players in a 360° video. */
(function () {
'use strict';
const A = window.App, { $, $$, esc, state, LEVELS, VENUES, byId, paddleSVG, levelFromOcc, dist, toast, modal, closeModal, save, CFG, PLAYERS_PER_COURT } = A;

/* Roboflow: public pickleball people-detection model. Uses the owner's publishable key from config; players never enter a key. */
const MODEL = 'pickleball-people-detection/1', CLASSES = ['people'], CONF = 0.4;
const rfKey = () => CFG.roboflowKey || '';
const countOf = preds => preds.filter(p => p.confidence >= CONF && CLASSES.includes(String(p.class).toLowerCase())).length;
const DEMO_FRAMES = (window.DEMO_FRAMES || []).map(f => ({ preds: f.preds.map(p => ({ x: p[0], y: p[1], width: p[2], height: p[3], confidence: p[4], class: p[5] })) }));

async function infer(b64) {
  const res = await fetch('https://serverless.roboflow.com/' + MODEL + '?api_key=' + encodeURIComponent(rfKey()) + '&confidence=25&overlap=50', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: b64 });
  if (!res.ok) throw new Error(res.status === 403 ? 'Roboflow rejected the key (403).' : 'Roboflow error ' + res.status);
  return res.json();
}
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
    onProg && onProg('Reading frame ' + (i + 1) + ' of ' + k + '…');
  }
  URL.revokeObjectURL(url); return out;
}

function openCheckIn(preId) {
  const c0 = preId ? byId(preId) : null;
  let mode = 'manual', lv = 0, verified = false, vfile = null;
  const court = () => c0 || byId($('#ciCourt').value);
  modal('<h3>' + (c0 ? 'Check in · ' + esc(c0.name) : 'Check in') + '</h3><div class="muted">How busy are the courts right now?</div>' +
    (c0 ? '' : '<div class="field" style="margin-top:12px">Court<select id="ciCourt">' + VENUES.slice().sort((a, b) => dist(a) - dist(b)).slice(0, 30).map(x => '<option value="' + x.id + '">' + esc(x.name) + ' · ' + dist(x).toFixed(1) + ' mi</option>').join('') + '</select></div>') +
    '<div class="seg full" id="ciMode" style="margin:14px 0"><button class="on" data-m="manual">Set it myself</button><button data-m="video">🎥 Roboflow · 360° video</button></div>' +
    '<div id="ciPane"></div>' +
    '<div class="field">How long will you play? (min)<input type="number" id="ciDur" min="0" placeholder="60"></div>' +
    '<div class="field">Comment<input id="ciCom" maxlength="140" placeholder="Courts 2 and 3 are free"></div>' +
    '<div class="row"><button class="btn" id="ciCancel">Cancel</button><button class="btn primary" style="flex:1" id="ciSubmit" disabled>Submit check-in</button></div>');
  const sync = () => { $$('#lvls button').forEach(b => b.classList.toggle('on', +b.dataset.lv === lv)); $('#ciSubmit').disabled = !lv; };

  function manualPane() {
    $('#ciPane').innerHTML = '<div class="lvls" id="lvls">' + LEVELS.map(l => '<button data-lv="' + l.n + '">' + paddleSVG(true, l.color, 22) + l.label + '</button>').join('') + '</div>' +
      '<div class="muted" style="margin:-4px 2px 14px">Empty = nobody playing. Full = every court taken and people waiting.</div>';
    sync();
  }
  function videoPane() {
    const c = court();
    $('#ciPane').innerHTML = '<div class="note vio">Film a 360° video from the middle of the courts. Roboflow counts the players, then sets the level from the number of courts and the people on them (' + PLAYERS_PER_COURT + ' per court). Only the count is kept, not the video.</div>' +
      '<div class="field">Courts available at this venue<input type="number" id="ciCourts" min="1" max="20" value="' + c.courts + '"></div>' +
      '<div class="field">360° video<input type="file" id="ciVideo" accept="video/*"></div>' +
      '<button class="btn dark block" id="ciRun" disabled>Count players with Roboflow</button><div id="ciRes"></div>';
    lv = 0; sync();
    $('#ciVideo').onchange = e => { vfile = e.target.files[0] || null; $('#ciRun').disabled = !vfile; lv = 0; $('#ciRes').innerHTML = ''; sync(); };
    $('#ciRun').onclick = async () => {
      const box = $('#ciRes'), btn = $('#ciRun'), k = Math.max(1, +$('#ciCourts').value || 1), live = !!rfKey();
      btn.disabled = true; box.innerHTML = '<div class="note vio" id="ciProg">Reading the video…</div>';
      try {
        const counts = [];
        if (live) {
          const frames = await sampleFrames(vfile, 8, t => { const p = $('#ciProg'); if (p) p.textContent = t; });
          for (let i = 0; i < frames.length; i++) {
            const p = $('#ciProg'); if (p) p.textContent = 'Roboflow is counting players · frame ' + (i + 1) + ' of ' + frames.length + '…';
            counts.push(countOf((await infer(frames[i])).predictions));
          }
        } else { await new Promise(r => setTimeout(r, 1200)); DEMO_FRAMES.forEach(f => counts.push(countOf(f.preds))); }
        const s = counts.slice().sort((a, b) => a - b), n = s[Math.floor(s.length / 2)], occ = Math.min(1, n / (k * PLAYERS_PER_COURT));
        lv = levelFromOcc(occ);
        const col = LEVELS[lv - 1].color, rows = A.courtsBoard({ courts: k }, { count: n, cap: k * PLAYERS_PER_COURT }).rows;
        box.innerHTML = '<div class="vres"><div class="vtop"><div><small>Players counted</small><b>' + n + '</b></div><div><small>Courts</small><b>' + k + '</b></div><div><small>Level</small><b style="color:' + col + '">' + LEVELS[lv - 1].label + '</b></div></div>' +
          '<div class="pds" style="margin:10px 0 4px;flex-wrap:wrap">' + rows.map(r => paddleSVG(r > 0, col, 18)).join('') + '</div>' +
          '<div class="muted">' + n + ' players ÷ (' + k + ' courts × ' + PLAYERS_PER_COURT + ') = ' + Math.round(occ * 100) + '% full. Frame counts: ' + counts.join(', ') + ' (median used).</div>' +
          (live ? '' : '<div class="note" style="margin-bottom:0">Demo result: Roboflow is not connected yet, so this uses recorded detections, not your video.</div>') + '</div>';
      } catch (err) { box.innerHTML = '<div class="note">' + esc(err.message) + '</div>'; }
      btn.disabled = false; sync();
    };
  }
  const setMode = m => { mode = m; $$('#ciMode button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); lv = 0; m === 'manual' ? manualPane() : videoPane(); };
  $('#ciMode').onclick = e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.m); };
  $('#ciPane').addEventListener('click', e => { const b = e.target.closest('#lvls button'); if (b) { lv = +b.dataset.lv; sync(); } });
  if ($('#ciCourt')) $('#ciCourt').onchange = () => { if (mode === 'video') videoPane(); };
  $('#ciCancel').onclick = closeModal;
  manualPane();
  if (navigator.geolocation) navigator.geolocation.getCurrentPosition(p => { state.pos = { lat: p.coords.latitude, lng: p.coords.longitude }; verified = dist(court()) < .2; }, () => {}, { timeout: 4000 });
  $('#ciSubmit').onclick = () => {
    const id = court().id, ts = Date.now(), via = mode === 'video' ? 'video' : 'manual', dur = +$('#ciDur').value || 0, comment = $('#ciCom').value;
    state.checkins.unshift({ court: id, level: lv, ts, comment, dur, via });
    A.submit({ court: id, level: lv, ts, via, dur, comment });
    const pts = 10 + (verified ? 5 : 0) + (via === 'video' ? 10 : 0); state.user.points += pts; save(); closeModal();
    toast('+' + pts + ' pts · ' + court().name + ' updated'); A.refreshAll(); if (state.sel) A.renderDetail(); if (state.view === 'profile') A.renderProfile();
  };
}
A.openCheckIn = openCheckIn;
})();

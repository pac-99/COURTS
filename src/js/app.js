/* COURTS app: events and boot. */
(function () {
'use strict';
const A = window.App, { $, state, VENUES, toast, save } = A;

document.addEventListener('click', e => {
  const t = e.target; let el;
  if ((el = t.closest('[data-fav]'))) { e.stopPropagation(); A.toggle('favs', el.dataset.fav); A.refreshCards(); return; }
  if ((el = t.closest('[data-open]'))) { A.openCourt(el.dataset.open); return; }
  if ((el = t.closest('[data-view]'))) { A.go(el.dataset.view); return; }
  if ((el = t.closest('[data-tab]'))) { state.tab = el.dataset.tab; A.renderDetail(); $('#panel').scrollTop = 0; return; }
  if ((el = t.closest('[data-status]'))) { state.status = el.dataset.status; A.renderPanel(); A.updatePins(); return; }
  switch ((t.closest('[id]') || {}).id) {
    case 'fabCi': A.openCheckIn(); break;
    case 'ciBtn': A.openCheckIn(state.sel); break;
    case 'backBtn': A.closeCourt(); break;
    case 'favBtn': A.toggle('favs', state.sel); A.renderDetail(); break;
    case 'locBtn': A.locate(); break;
    case 'fitBtn': A.fitAll(); break;
    case 'privLink': e.preventDefault(); A.openPrivacy(); break;
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-open]')) A.openCourt(e.target.dataset.open); });
document.addEventListener('input', e => { if (e.target.id === 'q') { state.q = e.target.value; A.refreshCards(); A.updatePins(); } });

/* boot */
A.initMap(); A.go('explore');
if (A.hasDemo) document.body.classList.add('has-demo');
A.pull(); setInterval(A.pull, 20000); A.loadOsm();
if (navigator.geolocation && !new URLSearchParams(location.search).get('demo')) navigator.geolocation.getCurrentPosition(p => { state.pos = { lat: p.coords.latitude, lng: p.coords.longitude }; A.refreshCards(); A.fitAll(); }, () => {}, { timeout: 5000 });
setInterval(() => { A.tickDemo(); A.refreshAll(); }, 4000);

/* ?demo=court|forecast|checkin|you opens that screen (used by showcase.html) */
const d = new URLSearchParams(location.search).get('demo'), first = VENUES[0] && VENUES[0].id;
if (d && first) setTimeout(() => {
  if (d === 'court' || d === 'forecast') { A.openCourt(first); A.setSheet('full'); if (d === 'forecast') { state.tab = 'forecast'; A.renderDetail(); } }
  else if (d === 'checkin') A.openCheckIn(first); else if (d === 'you') A.go('profile'); 
}, 300);
window.COURTS_APP = { state, reading: A.reading };
})();

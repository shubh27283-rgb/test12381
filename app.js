/* app.js — bootstrapper, auth gate controller, stream/mode router.
   Top bar: top-left diamond = unified Profile/Settings trigger,
   top-right Leaderboard trigger (the old settings gear is gone). */
import { initAuth, configureAuth } from './googleAuth.js';
import { getUser, subscribe, update, configureStore, setLeaderboardVisibility } from './cloudStore.js';
import { appConfig } from './config.js';
import { initData, overallPercent, breakdown, isDedicatedMode, activeSubjectKeys, subjectMeta, streamDef } from './progressEngine.js';
import { mount as mountFC, unmount as unFC } from './flashcards.js';
import { mount as mountQB, unmount as unQB } from './qbank.js';
import { mount as mountPYQ, unmount as unPYQ } from './pyq.js';
import { mount as mountFM, unmount as unFM } from './focusMode.js';
import { mount as mountLB, unmount as unLB } from './leaderboard.js';
import { mount as mountSyl, unmount as unSyl } from './syllabus.js';
import { mount as mountCorner } from './corners.js';
import { mount as mountProfile } from './profilePanel.js';
import { recalculate, canRecalculate, countdownParts } from './readiness.js';
import { mountCopyLock } from './copyLock.js';
import { guardState } from './cloudStore.js';
import { toast } from './toast.js';

const $ = s => document.querySelector(s);
let unsubs = [], activeView = 'home', pauseNoticeShown = 0;

function paint(user){
  if(!user) return;
  const g = guardState();
  $('#hudXp').textContent = user.stats.xp + ' XP';
  $('#hudStreak').textContent = user.stats.streakDays + '🔥';
  const stream = streamDef(user.profile.stream);
  const badge = $('#hudStream'); if(badge) badge.textContent = user.profile.stream;
  $('#dialPct').textContent = Math.round(overallPercent(user)) + '%';
  $('#dialLabel').textContent = isDedicatedMode(user) ? (user.profile.stream + ' readiness') : 'Board readiness';
  const cd = canRecalculate(user), btn = $('#recalcBtn');
  if(btn){ btn.disabled = !cd.allowed; btn.textContent = cd.allowed ? 'Recalculate readiness' : 'Recalculate in ' + countdownParts(cd.remainingMs).label; }
  const pause = $('#pauseBanner');
  if(pause){
    if(g.paused){
      pause.classList.remove('hidden');
      pause.textContent = `XP paused — activity rate exceeded (${g.xpLastMin}/${g.maxXpPerMin} XP this minute). Awards resume in ${countdownParts(g.remainingMs).label}. ${g.quarantinedXp} XP quarantined from leaderboard submission.`;
      if(Date.now() - pauseNoticeShown > 5000){ pauseNoticeShown = Date.now(); toast('XP paused — rate limit reached'); }
    } else pause.classList.add('hidden');
  }
}

(function bootstrap(){
  const a = configureAuth(appConfig.auth);
  const s = configureStore(appConfig.store);
  if(!a.clientIdConfigured) console.warn('[kognis] auth: clientId not configured');
  if(!s.configured) console.warn('[kognis] store: backend not configured — writes will roll back');
})();

mountCopyLock();

async function startApp(){
  $('#authGate').classList.add('hidden');
  $('#appShell').classList.remove('hidden');
  await initData();
  const u0 = getUser();
  if(u0 && u0.ui){ if(u0.ui.theme) document.body.dataset.theme = u0.ui.theme; if(u0.ui.palette) document.body.dataset.p = u0.ui.palette; }
  unsubs.push(subscribe(paint)); paint(getUser());
  setInterval(()=>paint(getUser()), 1000);

  const views = { home:mountHome, flash:mountFC, syl:mountSyl, pyq:mountPYQ, corner:mountCornerView, focus:mountFM, leader:mountLB };
  document.querySelectorAll('.nb').forEach(b=>b.onclick=()=>switchView(b.dataset.v));
  $('#signOutBtn').onclick = () => { unsubs.forEach(f=>f()); unsubs=[]; update(()=>{}).then(()=>location.reload()); };

  // top-left diamond → unified Profile/Settings panel
  $('#profileTrigger').onclick = () => openModal('Profile & settings', el=>mountProfile(el));
  // top-right → Leaderboard (replaces the gear icon)
  $('#leaderTrigger').onclick = () => { switchView('leader'); };
  $('#streamTrigger').onclick = () => openModal('Choose your stream', el=>{
    import('./streamSelect.js').then(m=>m.mount(el, ()=>{
      closeModal(); applyStreamChrome(); switchView('home');
    }));
  });
  applyStreamChrome();
  switchView('home');
}

/* Dedicated JEE/NEET modes hide the board Overview + board Syllabus blocks and
   swap in the exam-specific ones. Flashcards/Formulas/Tasks/Focus/points stay. */
function applyStreamChrome(){
  const user = getUser(); if(!user) return;
  const dedicated = isDedicatedMode(user);
  const def = streamDef(user.profile.stream);
  document.querySelectorAll('[data-board-only]').forEach(el=>el.classList.toggle('hidden', dedicated));
  document.querySelectorAll('[data-corner-only]').forEach(el=>el.classList.toggle('hidden', !dedicated));
  const nb = document.querySelector('[data-v="syl"]'); if(nb) nb.textContent = dedicated ? (user.profile.stream + ' Syllabus') : 'Board Syllabus';
  const cn = document.querySelector('[data-v="corner"]'); if(cn) cn.textContent = def.corner + ' Corner';
  const ov = document.querySelector('#v-home h2'); if(ov) ov.textContent = dedicated ? (user.profile.stream + ' readiness') : 'Board readiness';
}

function switchView(v){
  activeView = v;
  document.querySelectorAll('.nb').forEach(x=>x.classList.toggle('on', x.dataset.v===v));
  unFC(); unQB(); unPYQ(); unFM(); unLB(); unSyl();
  document.querySelectorAll('.view').forEach(el=>el.classList.add('hidden'));
  const el = document.getElementById('v-'+v); if(!el) return;
  el.classList.remove('hidden'); el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
  const host = el.querySelector('[data-mount]') || el;
  if(v==='home') mountHome();
  else if(v==='corner') mountCornerView(host);
  else if(v==='leader') mountLB(host);
  else if(v==='syl') mountSyl(host);
  else if(v==='pyq') mountPYQ(host);
  else if(v==='flash') mountFC(host);
  else if(v==='focus') mountFM(host);
}
function mountCornerView(host){
  const user = getUser();
  const corner = streamDef(user.profile.stream).corner;
  mountCorner(host, corner);
}
function mountHome(){
  const u = getUser(); if(!u) return;
  const bd = u.readiness.breakdown || {};
  const keys = activeSubjectKeys(u);
  const rows = keys.map(s=>{
    const meta = subjectMeta(u,s)||{name:s};
    const pct = (bd[s] && bd[s].pct) || 0;
    return `<div class="spr"><span class="nm">${meta.name}</span><span class="mb"><i style="width:${pct}%"></i></span><span class="pv">${pct}%</span></div>`;
  }).join('');
  $('#homeSubs').innerHTML = rows || '<p class="hint">Hit “Recalculate readiness” to compute your breakdown.</p>';
  const g = guardState();
  const stats = $('#homeStats');
  if(stats) stats.innerHTML = `
    <div class="stat"><b>${u.stats.xp}</b><span>XP</span></div>
    <div class="stat"><b>${u.stats.level}</b><span>Level</span></div>
    <div class="stat"><b>${Math.round(u.stats.focusMinutesTotal)}</b><span>Focus min</span></div>
    <div class="stat"><b>${u.stats.streakDays}</b><span>Streak</span></div>
    <div class="stat"><b>${g.breaches}</b><span>XP pauses</span></div>`;
}
$('#recalcBtn') && ($('#recalcBtn').onclick = async () => { const s = await recalculate(); if(s!=null) mountHome(); });

/* --- lightweight modal helper (shared by profile + stream pickers) --- */
function openModal(title, build){
  let ov = document.getElementById('kognisModal');
  if(!ov){
    ov = document.createElement('div'); ov.id='kognisModal'; ov.className='ov';
    ov.innerHTML = '<div class="md"><div class="mdhead"><b id="mdTitle"></b><button class="ib" id="mdClose">×</button></div><div id="mdBody"></div></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', e=>{ if(e.target===ov) closeModal(); });
    ov.querySelector('#mdClose').onclick = closeModal;
  }
  ov.classList.remove('hidden');
  ov.querySelector('#mdTitle').textContent = title;
  const body = ov.querySelector('#mdBody'); body.innerHTML='';
  build(body);
}
function closeModal(){ const ov=document.getElementById('kognisModal'); if(ov) ov.classList.add('hidden'); }

initAuth(startApp, ()=>location.reload());

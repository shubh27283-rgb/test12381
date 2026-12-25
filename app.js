/* app.js — v1 UI shell (restored) driving all v3 features.
   Top bar + nav + account modal + stream-setup modal are the ORIGINAL v1 UI.
   Every v3 capability (streams, syllabus revision stages, PYQ module, JEE/NEET
   corners, guards/XP ledger, profile settings, dual-dropdown leaderboard,
   focus integrity, cloud schema v3) is wired in behind the v1 chrome. */
import { initAuth, configureAuth, signOut } from './googleAuth.js';
import { getUser, subscribe, update, configureStore, setLeaderboardVisibility,
         clearLocalMirror, grantXp, guardState } from './cloudStore.js';
import { appConfig } from './config.js';
import { initData, overallPercent, breakdown, isDedicatedMode, activeSubjectKeys,
         subjectMeta, streamDef, activeSyllabus } from './progressEngine.js';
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
import { toast } from './toast.js';

const $ = s => document.querySelector(s);
let unsubs = [], pauseNoticeShown = 0;

/* v1 stream ids -> v3 stream ids (keep the v1 stream-setup modal working) */
const STREAM_MAP = { pcm:'PCM', pcb:'PCB', pcmb:'PCM', comm:'PCM' };
const STREAM_SUBJECTS = { pcm:['042','043','041'], pcb:['042','043','041'], pcmb:['042','043','041'], comm:['042','043','041'] };
let selectedStream = 'pcm';

function paint(user){
  if(!user) return;
  const g = guardState();
  $('#hudXp').textContent = (user.stats?.xp||0) + ' XP';
  $('#hudStreak').textContent = (user.stats?.streakDays||0) + '🔥';
  $('#dialPct').textContent = Math.round(overallPercent(user)) + '%';
  const arc = $('#dialArc');
  if(arc) arc.setAttribute('stroke-dashoffset', String(326.7 * (1 - Math.round(overallPercent(user))/100)));
  const cd = canRecalculate(user), btn = $('#recalcBtn');
  if(btn){ btn.disabled = !cd.allowed;
    btn.textContent = cd.allowed ? 'Recalculate readiness' : 'Recalculate in ' + countdownParts(cd.remainingMs).label; }
  const vis = $('#visLeaderboard');
  if(vis) vis.checked = !(user.visibility && user.visibility.leaderboard === false);
  const emailEl = $('#accountEmail');
  if(emailEl) emailEl.textContent = user.profile?.email
    ? `${user.profile.displayName||'Student'} · ${user.profile.email}` : (user.profile?.displayName||'Student');
  const pause = $('#pauseBanner');
  if(pause){
    if(g.paused){ pause.classList.remove('hidden');
      pause.textContent = `XP paused — activity rate exceeded (${g.xpLastMin}/${g.maxXpPerMin} XP this minute). Awards resume in ${countdownParts(g.remainingMs).label}. ${g.quarantinedXp} XP quarantined.`;
      if(Date.now()-pauseNoticeShown>5000){ pauseNoticeShown=Date.now(); toast('XP paused — rate limit reached'); }
    } else pause.classList.add('hidden');
  }
}

(function bootstrap(){
  const a = configureAuth(appConfig.auth);
  const s = configureStore(appConfig.store);
  if(!a.clientIdConfigured) console.warn('[kognis] auth: clientId not configured');
  if(!s.configured) console.info('[kognis] store: local mirror mode active (no DB)');
})();

mountCopyLock();

function openStreamModal(){
  const modal = $('#streamSetupModal'); if(!modal) return;
  modal.classList.remove('hidden');
  modal.querySelectorAll('.sc2').forEach(b=>{
    b.classList.toggle('on', b.dataset.stream === selectedStream);
    b.onclick = () => { selectedStream = b.dataset.stream;
      modal.querySelectorAll('.sc2').forEach(x=>x.classList.toggle('on', x===b)); };
  });
}

async function startApp(){
  $('#authGate').classList.add('hidden');
  await initData();
  const u0 = getUser();
  if(u0 && u0.ui){ if(u0.ui.theme) document.body.dataset.theme = u0.ui.theme; if(u0.ui.palette) document.body.dataset.p = u0.ui.palette; }

  if(u0 && (!u0.profile?.onboardingComplete || !u0.profile?.stream)) openStreamModal();
  else $('#appShell').classList.remove('hidden');

  unsubs.forEach(f=>f());
  unsubs = [subscribe(paint)];
  paint(getUser());
  setInterval(()=>paint(getUser()), 1000);
  applyStreamChrome();

  const views = { home:mountHome, flash:mountFC, qbank:mountQB, focus:mountFM, leader:mountLB };
  document.querySelectorAll('.nb').forEach(b=>{ b.onclick = () => switchView(b.dataset.v); });

  // v1 account modal (gear) — now also hosts the v3 profile settings
  $('#accountBtn').onclick = () => { $('#accountModal').classList.remove('hidden'); mountProfileIntoModal(); };
  $('#closeAccountBtn').onclick = () => $('#accountModal').classList.add('hidden');
  $('#accountModal').onclick = e => { if(e.target.id==='accountModal') $('#accountModal').classList.add('hidden'); };
  $('#visLeaderboard').onchange = async e => {
    await setLeaderboardVisibility(e.target.checked);
    toast(e.target.checked ? 'Visible on leaderboard' : 'Now shown as Anonymous');
  };
  $('#editStreamBtn').onclick = () => { $('#accountModal').classList.add('hidden'); openStreamModal(); };
  $('#saveStreamBtn').onclick = async () => {
    const v3id = STREAM_MAP[selectedStream] || 'PCM';
    await update(doc=>{
      doc.profile.stream = v3id;
      doc.profile.subjects = STREAM_SUBJECTS[selectedStream];
      doc.profile.userSubjects = STREAM_SUBJECTS[selectedStream].slice();
      doc.profile.onboardingComplete = true;
    });
    $('#streamSetupModal').classList.add('hidden');
    $('#appShell').classList.remove('hidden');
    applyStreamChrome(); mountHome(); toast('Workspace ready');
  };
  $('#clearLocalBtn').onclick = () => {
    const cur = getUser(); if(cur) clearLocalMirror(cur.uid);
    toast('Local mirror cleared'); setTimeout(()=>location.reload(), 400);
  };
  $('#accountSignOutBtn').onclick = async () => {
    unsubs.forEach(f=>f()); unsubs = [];
    await signOut(()=>location.reload());
  };

  mountHome();
}

/* v3 feature: dedicated JEE/NEET chrome + corner tab, layered onto the v1 nav */
function applyStreamChrome(){
  const user = getUser(); if(!user) return;
  const dedicated = isDedicatedMode(user);
  const def = streamDef(user.profile.stream);
  document.querySelectorAll('[data-board-only]').forEach(el=>el.classList.toggle('hidden', dedicated));
  const qb = document.querySelector('[data-v="qbank"]');
  if(qb) qb.textContent = 'QBank / PYQ';
  const ov = document.querySelector('#v-home h2'); if(ov) ov.textContent = dedicated ? (user.profile.stream+' readiness') : 'Board readiness';
}

function switchView(v){
  document.querySelectorAll('.nb').forEach(x=>x.classList.toggle('on', x.dataset.v===v));
  unFC(); unQB(); unPYQ(); unFM(); unLB(); unSyl();
  document.querySelectorAll('.view').forEach(el=>el.classList.add('hidden'));
  const el = document.getElementById('v-'+v); if(!el) return;
  el.classList.remove('hidden'); el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
  const host = el.querySelector('[data-mount]') || el;
  if(v==='home') mountHome();
  else if(v==='flash') mountFC(host);
  else if(v==='qbank') mountQbankWithPYQ(host);
  else if(v==='focus') mountFM(host);
  else if(v==='leader') mountLB(host);
}

/* v1 had a combined "QBank / PYQ" tab. v3 split it into qbank + pyq + syllabus
   + corners. We keep the v1 single tab but expose ALL v3 modules via sub-tabs. */
function mountQbankWithPYQ(host){
  host.innerHTML = `
    <div class="subpick" id="qSubTabs">
      <button class="sp-tab on" data-t="qbank">MCQ practice</button>
      <button class="sp-tab" data-t="pyq">PYQ</button>
      <button class="sp-tab" data-t="syl">Syllabus &amp; revision</button>
      <button class="sp-tab" data-t="corner">Exam corner</button>
    </div>
    <div id="qHost"></div>`;
  const qh = host.querySelector('#qHost');
  const load = t => {
    unQB(); unPYQ(); unSyl();
    qh.innerHTML = '';
    if(t==='qbank') mountQB(qh);
    else if(t==='pyq') mountPYQ(qh);
    else if(t==='syl') mountSyl(qh);
    else if(t==='corner'){ const u=getUser(); mountCorner(qh, streamDef(u.profile.stream).corner); }
  };
  host.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{
    host.querySelectorAll('[data-t]').forEach(x=>x.classList.toggle('on', x===b)); load(b.dataset.t);
  });
  load('qbank');
}

function mountProfileIntoModal(){
  const host = $('#accountModalBody'); if(!host) return;
  host.innerHTML = '';
  mountProfile(host);
}

function mountHome(){
  const u = getUser(); if(!u) return;
  const bd = (u.readiness && u.readiness.breakdown) || {};
  const keys = activeSubjectKeys(u);
  $('#homeSubs').innerHTML = keys.map(s=>{
    const meta = subjectMeta(u,s) || {name:s};
    const pct = (bd[s] && bd[s].pct) || 0;
    return `<div class="spr"><span class="nm">${meta.name}</span><span class="mb"><i style="width:${pct}%"></i></span><span class="pv">${pct}%</span></div>`;
  }).join('') || '<p class="hint">Hit “Recalculate readiness” to compute your breakdown.</p>';
  const stats = $('#homeStats');
  if(stats){ const g = guardState();
    stats.innerHTML = `
      <div class="stat"><b>${u.stats.xp}</b><span>XP</span></div>
      <div class="stat"><b>${u.stats.level}</b><span>Level</span></div>
      <div class="stat"><b>${Math.round(u.stats.focusMinutesTotal)}</b><span>Focus min</span></div>
      <div class="stat"><b>${u.stats.streakDays}</b><span>Streak</span></div>
      <div class="stat"><b>${g.breaches}</b><span>XP pauses</span></div>`; }
}

$('#recalcBtn') && ($('#recalcBtn').onclick = async () => { const s = await recalculate(); if(s!=null) mountHome(); });

initAuth(startApp, ()=>location.reload());

/* app.js — bootstrapper, auth gate controller, state subscriber. */
import { initAuth } from './googleAuth.js';
import { configureAuth } from './googleAuth.js';
import { getUser, subscribe, update, configureStore } from './cloudStore.js';
import { appConfig } from './config.js';
import { initData, overallPercent } from './progressEngine.js';
import { mount as mountFC, unmount as unFC } from './flashcards.js';
import { mount as mountQB, unmount as unQB } from './qbank.js';
import { mount as mountFM, unmount as unFM } from './focusMode.js';
import { recalculate, canRecalculate, countdownParts } from './readiness.js';
import { mount as mountLB } from './leaderboard.js';
import { mountCopyLock } from './copyLock.js';
import { toast } from './toast.js';
import { setLeaderboardVisibility } from './cloudStore.js';

const $=s=>document.querySelector(s);
let unsubs=[];

function paint(user){
  if(!user) return;
  $('#hudXp').textContent=user.stats.xp+' XP';
  $('#hudStreak').textContent=user.stats.streakDays+'🔥';
  $('#dialPct').textContent=Math.round(overallPercent(user))+'%';
  const cd=canRecalculate(user), btn=$('#recalcBtn');
  if(btn){
    btn.disabled=!cd.allowed;
    btn.textContent=cd.allowed?'Recalculate readiness':'Recalculate in '+countdownParts(cd.remainingMs).label;
  }
}

/* Fail-closed boot: inject config first, then init. If either hook reports
   unconfigured, the auth gate stays up with a visible reason. */
(function bootstrap(){
  const a = configureAuth(appConfig.auth);
  const s = configureStore(appConfig.store);
  if(!a.clientIdConfigured) console.warn('[kognis] auth: clientId not configured');
  if(!s.configured)         console.warn('[kognis] store: backend not configured — writes will roll back');
})();

/* Copy deterrent + privacy toggle are wired at module load, NOT inside startApp():
   the deterrent must be active even when auth is unconfigured, and the toggle must
   reflect the privacy state before any sign-in. Idempotent: mountCopyLock() is
   called once here and never again. */
mountCopyLock();
(function initPrivacyToggle(){
  const vis=$('#visLeaderboard');
  if(!vis) return;
  const u=getUser();
  vis.checked = !(u && u.visibility && u.visibility.leaderboard === false);
  vis.onchange = async () => {
    await setLeaderboardVisibility(vis.checked);
    toast(vis.checked?'You are visible on the leaderboard':'You now appear as Anonymous');
  };
})();

async function startApp(){
  $('#authGate').classList.add('hidden');
  $('#appShell').classList.remove('hidden');
  await initData();
  unsubs.push(subscribe(paint)); paint(getUser());
  setInterval(()=>paint(getUser()),1000); // live cooldown countdown
  const views={ home:null, flash:mountFC, qbank:mountQB, focus:mountFM, leader:mountLB };
  document.querySelectorAll('.nb').forEach(b=>b.onclick=()=>{
    document.querySelectorAll('.nb').forEach(x=>x.classList.toggle('on',x===b));
    unFC(); unQB(); unFM();
    document.querySelectorAll('.view').forEach(v=>v.classList.add('hidden'));
    const id='v-'+b.dataset.v, el=document.getElementById(id);
    el.classList.remove('hidden'); el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
    if(views[b.dataset.v]) views[b.dataset.v](el.querySelector('[data-mount]')||el);
    if(b.dataset.v==='home') mountHome();
  });
  $('#signOutBtn').onclick=()=>{ unsubs.forEach(f=>f()); unsubs=[]; update(()=>{}).then(()=>location.reload()); };
  mountHome();
}
function mountHome(){
  const u=getUser(); if(!u) return;
  const bd=u.readiness.breakdown||{};
  $('#homeSubs').innerHTML=Object.keys(bd).map(s=>
    `<div class="spr"><span class="nm">${bd[s].name}</span><span class="mb"><i style="width:${bd[s].pct}%"></i></span><span class="pv">${bd[s].pct}%</span></div>`).join('')
    || '<p class="hint">Hit “Recalculate readiness” to compute your breakdown.</p>';
}
$('#recalcBtn')&&($('#recalcBtn').onclick=async()=>{ const s=await recalculate(); if(s!=null) mountHome(); });

initAuth(startApp, ()=>location.reload());

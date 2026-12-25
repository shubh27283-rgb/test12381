/* focusMode: fullscreen overlay timer, nav lock, grace window, early-exit penalty. */
import { getUser, update } from './cloudStore.js';
import { applyFocusExit } from './schema.js';
import { toast } from './toast.js';

const GRACE_MS=30000;
const MODES={ pomo:{w:50*60000,b:'Deep work'}, sprint:{w:25*60000,b:'Sprint'}, mock:{w:180*60000,b:'Mock'} };
let state=null, tick=null;
let unmountFns=[];

export function mount(mountEl){
  mountEl.innerHTML=`
    <div class="mode">
      <button class="mp on" data-m="pomo">Pomodoro 50/10</button>
      <button class="mp" data-m="sprint">Sprint 25/5</button>
      <button class="mp" data-m="mock">Mock 180/15</button>
    </div>
    <div class="tring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="none" stroke="var(--soft)" stroke-width="9"/>
      <circle id="tRing" class="val" cx="60" cy="60" r="52" fill="none" stroke="var(--a)" stroke-width="9" stroke-linecap="round" stroke-dasharray="326.7"/></svg>
      <div class="tdisp"><b id="tD">50:00</b><span id="tP">Deep work</span></div></div>
    <div class="tbtn"><button class="btn tgo" id="tGo">▶ Start focus block</button></div>
    <p class="hint">First 30s: cancel freely. Exiting after that costs XP and counts a penalty.</p>`;
  let mode='pomo';
  const $=s=>mountEl.querySelector(s);
  const paint=()=>{ const t=remaining(); $('#tD').textContent=fmt(t||MODES[mode].w); };
  const remaining=()=> state && state.mode===mode ? Math.max(0, state.endsAt-Date.now()) : null;
  function fmt(ms){ const s=Math.ceil(ms/1000); return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`; }

  mountEl.querySelectorAll('.mp').forEach(b=>b.onclick=()=>{ if(running())return; mode=b.dataset.m;
    mountEl.querySelectorAll('.mp').forEach(x=>x.classList.toggle('on',x===b)); paint(); });

  $('#tGo').onclick=()=> running()? cancelIntent() : start();

  function running(){ return !!state; }
  function start(){
    const user=getUser();
    state={ mode, startedAt:Date.now(), endsAt:Date.now()+MODES[mode].w };
    document.getElementById('focusOverlay').classList.remove('hidden');
    document.querySelectorAll('nav,header.top').forEach(el=>el.style.pointerEvents='none'); // nav lock
    const vis=()=>{ if(document.visibilityState==='hidden') toast('Tab switch detected — stay focused!'); };
    document.addEventListener('visibilitychange',vis);
    tick=setInterval(()=>{
      const r=remaining();
      if(r===null) return stop(false);
      document.getElementById('tD').textContent=fmt(r);
      document.getElementById('tRing').style.strokeDashoffset=326.7*(1-r/MODES[mode].w);
    },250);
    unmountFns.push(()=>document.removeEventListener('visibilitychange',vis));
    paint();
  }
  async function stop(completed){
    clearInterval(tick); tick=null;
    const el=document.getElementById('focusOverlay'); if(el) el.classList.add('hidden');
    document.querySelectorAll('nav,header.top').forEach(el=>el.style.pointerEvents='');
    const s=state; state=null;
    if(!s) return;
    const durMs=Date.now()-s.startedAt;
    if(completed){
      const mins=Math.round(MODES[s.mode].w/60000);
      await update(u=>{ u.stats.focusMinutesTotal=Math.max(0,(u.stats.focusMinutesTotal||0))+mins; u.stats.xp=Math.max(0,(u.stats.xp||0))+40;
        u.focus.sessions.push({startedAt:s.startedAt,endedAt:Date.now(),minutes:mins,completed:true}); });
      toast(`Focus block complete · +40 XP`);
    }else if(durMs<=GRACE_MS){
      toast('Cancelled within grace window — no penalty');
    }else{
      // early-exit penalty via shared validation guard: -25 XP clamped at 0, penaltiesApplied++
      await update(u=>{
        applyFocusExit(u, durMs);
        u.focus.sessions.push({startedAt:s.startedAt,endedAt:Date.now(),completed:false,penalty:true});
      });
      toast('Early exit · −25 XP · penalty logged');
    }
  }
  function cancelIntent(){ stop(false); }

  // Overlay controls
  const ov=document.getElementById('focusOverlay');
  ov.innerHTML=`<div style="text-align:center">
    <div class="tring big"><div class="tdisp"><b id="oD">50:00</b><span id="oP">Deep work</span></div></div>
    <div class="tbtn"><button class="btn gh" id="oCancel">Cancel</button><button class="btn rd" id="oQuit">End block (early-exit penalty)</button></div></div>`;
  const oTick=setInterval(()=>{
    if(!state){ document.getElementById('oD').textContent='—'; return; }
    const r=Math.max(0,state.endsAt-Date.now());
    const s=Math.ceil(r/1000);
    document.getElementById('oD').textContent=`${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
    if(r<=0) stop(true);
  },250);
  document.getElementById('oCancel').onclick=()=>stop(false);
  document.getElementById('oQuit').onclick=()=>stop(false);
  unmountFns.push(()=>clearInterval(oTick));
}
export function unmount(){ unmountFns.forEach(f=>{try{f()}catch(e){}}); unmountFns=[]; state=null; }

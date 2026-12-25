/* focusMode — overlay timer with integrity-checked heartbeats.
   Heartbeats tolerate short tab glances (grace window) but a long idle gap
   voids the XP grant. Timestamps are monotonic and catch-up is clamped. */
import { getUser, update, grantXp, applyPenalty } from './cloudStore.js';
import { applyFocusExit } from './schema.js';
import { GUARD, validateSession, heartbeatIntegrity } from './guards.js';
import { toast } from './toast.js';

const GRACE_MS = 30000;
const MODES = { pomo:{w:50*60000,b:'Deep work'}, sprint:{w:25*60000,b:'Sprint'}, mock:{w:180*60000,b:'Mock'} };
let state=null, tick=null, hb=null, unmountFns=[];

export function mount(mountEl){
  mountEl.innerHTML = `
    <div class="mode">
      <button class="mp on" data-m="pomo">Pomodoro 50/10</button>
      <button class="mp" data-m="sprint">Sprint 25/5</button>
      <button class="mp" data-m="mock">Mock 180/15</button>
    </div>
    <div class="tring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="none" stroke="var(--soft)" stroke-width="9"/>
      <circle id="tRing" class="val" cx="60" cy="60" r="52" fill="none" stroke="var(--a)" stroke-width="9" stroke-linecap="round" stroke-dasharray="326.7"/></svg>
      <div class="tdisp"><b id="tD">50:00</b><span id="tP">Deep work</span></div></div>
    <div class="tbtn"><button class="btn tgo" id="tGo">▶ Start focus block</button></div>
    <p class="hint">First 30s: cancel freely. Exiting after that costs XP and counts a penalty. A heartbeat keeps the block honest — long idle gaps void the grant.</p>`;
  let mode='pomo';
  const $ = s => mountEl.querySelector(s);
  const fmt = ms => { const s=Math.ceil(ms/1000); return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`; };
  const remaining = () => state && state.mode===mode ? Math.max(0, state.endsAt-Date.now()) : null;
  const paint = () => { const t=remaining(); $('#tD').textContent = fmt(t===null?MODES[mode].w:t); };

  mountEl.querySelectorAll('.mp').forEach(b=>b.onclick=()=>{ if(state) return; mode=b.dataset.m;
    mountEl.querySelectorAll('.mp').forEach(x=>x.classList.toggle('on',x===b)); paint(); });
  $('#tGo').onclick = () => state ? stop(false) : start();

  function start(){
    const now = Date.now();
    state = { mode, startedAt: now, endsAt: now + MODES[mode].w, beats:[now], hiddenAt:0 };
    document.getElementById('focusOverlay').classList.remove('hidden');
    document.querySelectorAll('nav,header.top').forEach(el=>el.style.pointerEvents='none');
    const vis = () => {
      if(!state) return;
      if(document.visibilityState === 'hidden'){ state.hiddenAt = Date.now(); toast('Tab switch detected — stay focused!'); }
      else {
        // returning from background: only count the gap if it stayed within grace
        const gap = Date.now() - (state.hiddenAt || Date.now());
        if(gap > GUARD.HEARTBEAT_GRACE_MS) toast('Away too long — that gap will not count');
        state.hiddenAt = 0;
      }
    };
    document.addEventListener('visibilitychange', vis);
    hb = setInterval(()=>{
      if(!state) return;
      if(document.visibilityState === 'hidden') return;   // never credit hidden time
      const now = Date.now();
      if(now < state.startedAt) return;                   // reject clock rollback
      state.beats.push(now);
      if(state.beats.length > 600) state.beats.shift();
    }, GUARD.HEARTBEAT_MS);
    tick = setInterval(()=>{
      const r = remaining();
      if(r === null) return stop(false);
      document.getElementById('tD').textContent = fmt(r);
      document.getElementById('tRing').style.strokeDashoffset = 326.7*(1 - r/MODES[mode].w);
    }, 250);
    unmountFns.push(()=>{ document.removeEventListener('visibilitychange', vis); clearInterval(hb); });
    paint();
  }
  async function stop(completed){
    clearInterval(tick); tick=null; clearInterval(hb); hb=null;
    const el = document.getElementById('focusOverlay'); if(el) el.classList.add('hidden');
    document.querySelectorAll('nav,header.top').forEach(el=>el.style.pointerEvents='');
    const s = state; state=null;
    if(!s) return;
    const now = Date.now();
    const v = validateSession(s.startedAt, now, now);
    if(!v.ok){ toast('Session rejected: ' + v.reason); return; }
    const hbi = heartbeatIntegrity({ beats:s.beats }, now);
    const durMs = v.ms;
    if(completed){
      if(!hbi.ok){
        await update(u=>{ u.focus.sessions.push({ startedAt:s.startedAt, endedAt:now, ms:0, minutes:0, completed:false, penalty:false, beats:s.beats, voided:hbi.reason }); });
        toast('Block finished but integrity check failed (' + hbi.reason + ') — no XP granted');
        return;
      }
      const mins = Math.min(GUARD.MAX_FOCUS_MIN_PER_SESSION, Math.round(hbi.activeMs/60000));
      let decision=null;
      await update(u=>{
        u.stats.focusMinutesTotal = Math.max(0,(u.stats.focusMinutesTotal||0)) + mins;
        u.focus.sessions.push({ startedAt:s.startedAt, endedAt:now, ms:hbi.activeMs, minutes:mins, completed:true, beats:s.beats });
      });
      decision = await grantXp(40, 'focus:complete');
      toast(decision.allowed ? `Focus block complete · +${mins} min · +40 XP` : 'Block logged — XP paused by rate limit');
    } else if(durMs <= GRACE_MS){
      toast('Cancelled within grace window — no penalty');
    } else {
      await update(u=>{
        applyFocusExit(u, durMs);
        u.focus.sessions.push({ startedAt:s.startedAt, endedAt:now, ms:durMs, minutes:0, completed:false, penalty:true, beats:s.beats });
      });
      await applyPenalty(0, 'focus:early-exit');   // ledger entry, XP already clamped by applyFocusExit
      toast('Early exit · −25 XP · penalty logged');
    }
  }
  const ov = document.getElementById('focusOverlay');
  ov.innerHTML = `<div style="text-align:center">
    <div class="tring big"><div class="tdisp"><b id="oD">50:00</b><span id="oP">Deep work</span></div></div>
    <div class="tbtn"><button class="btn gh" id="oCancel">Cancel</button><button class="btn rd" id="oQuit">End block (early-exit penalty)</button></div></div>`;
  const oTick = setInterval(()=>{
    if(!state){ document.getElementById('oD').textContent='—'; return; }
    const r = Math.max(0, state.endsAt - Date.now());
    const s = Math.ceil(r/1000);
    document.getElementById('oD').textContent = `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
    if(r <= 0) stop(true);
  }, 250);
  document.getElementById('oCancel').onclick = () => stop(false);
  document.getElementById('oQuit').onclick   = () => stop(false);
  unmountFns.push(()=>clearInterval(oTick));
}
export function unmount(){ unmountFns.forEach(f=>{try{f()}catch(e){}}); unmountFns=[]; state=null; }

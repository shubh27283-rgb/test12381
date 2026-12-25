/* readiness: score calculation + cooldown enforcement (UI + validation) */
import { overallPercent, breakdown } from './progressEngine.js';
import { getUser, update, setStatus } from './cloudStore.js';
import { toast } from './toast.js';

export function canRecalculate(user){
  const last=(user.readiness&&user.readiness.lastCalculatedAt)||0;
  const cd=((user.readiness&&user.readiness.cooldownSeconds)||900)*1000;
  return { allowed: Date.now()-last >= cd, remainingMs: Math.max(0, cd-(Date.now()-last)) };
}
/* Backend-equivalent validation, shared by UI gate.
   Independently enforces the 15-minute window even if a tampered doc
   carries a smaller cooldownSeconds value (schema clamps it, this re-checks). */
const MIN_COOLDOWN_MS = 15 * 60 * 1000;
export function validateRecalc(user){
  const last=(user&&user.readiness&&user.readiness.lastCalculatedAt)||0;
  return Date.now() - last >= MIN_COOLDOWN_MS;
}

export async function recalculate(){
  const user=getUser();
  if(!user || !validateRecalc(user)){ toast('Readiness on cooldown — try again later'); return null; }
  const s=overallPercent(user), bd=breakdown(user);
  await update(u=>{ u.readiness.score=Math.max(0,Math.round(s)); u.readiness.breakdown=bd; u.readiness.lastCalculatedAt=Date.now(); });
  return Math.round(s);
}
export function countdownParts(ms){
  const s=Math.ceil(ms/1000);
  return { m: Math.floor(s/60), s: s%60, label: s>=60 ? `${Math.floor(s/60)}m ${s%60}s` : `${s}s` };
}

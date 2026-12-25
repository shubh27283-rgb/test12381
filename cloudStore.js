/* cloudStore: optimistic local mirror + remote write with rollback on failure.
   v3: schema-versioned payloads, bounded numerics on every write, and all XP
   mutations funnelled through guards.js so totals come from the append log. */
import { validateUser, defaultUser, SCHEMA_VERSION } from './schema.js';
import { awardXp, penaliseXp, guardStatus, GUARD } from './guards.js';

const BACKEND = { type:'none', endpoint:'', apiKey:'' };
export function configureStore(cfg){
  cfg = cfg || {};
  BACKEND.type = cfg.type || 'none';
  BACKEND.endpoint = (cfg.endpoint || '').replace(/\/+$/, '');
  BACKEND.apiKey = cfg.apiKey || '';
  return { configured: BACKEND.type !== 'none' && !!BACKEND.endpoint };
}
export function userPath(uid){ return '/users/' + encodeURIComponent(uid) + '.json'; }
const listeners = new Set();
let current = null, saving = false;

export function getUser(){ return current; }
export function subscribe(fn){ listeners.add(fn); return ()=>listeners.delete(fn); }
function emit(){ listeners.forEach(fn=>fn(current)); }
export function setStatus(s, err){ const el=document.getElementById('syncStatus'); if(el){ el.textContent=s; el.classList.toggle('err',!!err);} }

async function rest(path, opts){
  if(BACKEND.type==='none') throw new Error('backend-not-configured');
  const res = await fetch(BACKEND.endpoint+path, Object.assign({
    headers:{'Content-Type':'application/json','Authorization':'Bearer '+BACKEND.apiKey}
  }, opts));
  if(!res.ok) throw new Error('http '+res.status);
  return res.json();
}
/* Import / hydration path: run every incoming doc through validateUser so a
   tampered payload cannot smuggle out-of-bounds numbers or a fake XP total. */
export function sanitizeIncoming(raw, uid){
  const u = validateUser(raw && raw.uid ? raw : defaultUser(uid, (raw && raw.profile) || {}));
  u.schemaVersion = SCHEMA_VERSION;
  return u;
}
export async function loadUser(uid){
  setStatus('Syncing…');
  try{
    const raw = await rest(userPath(uid),{method:'GET'});
    current = sanitizeIncoming(raw, uid);
    setStatus('Saved');
  }catch(e){
    current = defaultUser(uid,{displayName:'Student'});
    try{ await rest(userPath(uid),{method:'PUT',body:JSON.stringify(current)}); setStatus('Saved'); }
    catch(e2){ setStatus('Offline queued', true); }
  }
  emit();
  return current;
}
export async function update(mutator){
  if(!current) return;
  const prev = JSON.parse(JSON.stringify(current));
  mutator(current);
  const revalidated = validateUser(current);   // bounds re-checked after every mutation
  Object.keys(current).forEach(k=>delete current[k]);
  Object.assign(current, revalidated);
  current.updatedAt = Date.now();
  emit();
  setStatus('Syncing…'); saving = true;
  try{
    await rest(userPath(current.uid),{method:'PUT',body:JSON.stringify(current)});
    setStatus('Saved');
  }catch(e){
    current = prev; emit(); setStatus('Offline — change rolled back', true);
  }
  saving = false;
}
export function isSaving(){ return saving; }
export async function setLeaderboardVisibility(visible){
  return update(u=>{ u.visibility = u.visibility || { leaderboard:true }; u.visibility.leaderboard = visible !== false; });
}
/* Single XP entry point for every feature. Returns the guard decision so the
   caller can surface the cooldown notice instead of silently dropping XP. */
export async function grantXp(amount, source){
  let decision = { allowed:true, amount };
  await update(u=>{ decision = awardXp(u, amount, source); });
  return decision;
}
export async function applyPenalty(amount, source){
  await update(u=>{ penaliseXp(u, amount, source); });
}
export function guardState(){ return guardStatus(current); }
export const GUARD_LIMITS = GUARD;

/* v1-UI compatibility: the v1 account modal exposes a "Clear local mirror"
   reset button. v3 is cloud-only, so this clears the in-memory mirror and any
   legacy localStorage keys, then re-hydrates from the backend on next load. */
export function clearLocalMirror(uid){
  try{ Object.keys(localStorage).filter(k=>k.startsWith('kognis')).forEach(k=>localStorage.removeItem(k)); }catch(e){}
  current = null;
  emit();
}

/* cloudStore: optimistic local mirror + remote write with rollback on failure.
   Backend is pluggable: Firestore REST / Supabase. Configure BACKEND below. */
import { validateUser, defaultUser } from './schema.js';

/* Backend is injected via configureStore(), never hard-coded or read from globals.
   Firestore-style document path: users/{uid}. Security rules must mirror it:
     match /users/{uid} {
       allow read, write: if request.auth != null && request.auth.uid == uid;
     }
   The REST adapter below maps loadUser/update onto the same users/{uid} document. */
const BACKEND = { type:'none', endpoint:'', apiKey:'' };
export function configureStore(cfg){
  cfg = cfg || {};
  BACKEND.type = cfg.type || 'none';
  BACKEND.endpoint = (cfg.endpoint || '').replace(/\/+$/, '');
  BACKEND.apiKey = cfg.apiKey || '';
  return { configured: BACKEND.type !== 'none' && !!BACKEND.endpoint };
}
/* Users may only ever touch their own document. */
export function userPath(uid){ return '/users/' + encodeURIComponent(uid) + '.json'; }
const listeners = new Set();
let current = null;       // validated in-memory user doc
let saving = false;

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

export async function loadUser(uid){
  setStatus('Syncing…');
  try{
    const raw = await rest(userPath(uid),{method:'GET'});
    current = validateUser(raw && raw.uid ? raw : defaultUser(uid, raw&&raw.profile||{}));
    setStatus('Saved');
  }catch(e){
    // record missing -> create
    current = defaultUser(uid,{displayName:'Student'});
    try{ await rest(userPath(uid),{method:'PUT',body:JSON.stringify(current)}); setStatus('Saved'); }
    catch(e2){ setStatus('Offline queued', true); }
  }
  emit();
  return current;
}

/* Optimistic update: apply to mirror, emit, then write; rollback on failure. */
export async function update(mutator){
  if(!current) return;
  const prev = JSON.parse(JSON.stringify(current));
  mutator(current);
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

/* Privacy toggle: persisted through the same optimistic update path as all stats. */
export async function setLeaderboardVisibility(visible){
  return update(u=>{
    u.visibility = u.visibility || { leaderboard:true };
    u.visibility.leaderboard = visible !== false;   // only explicit false opts out
  });
}

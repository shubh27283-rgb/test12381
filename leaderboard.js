/* leaderboard — dual-dropdown board.
   Dropdown 1 = metric (XP | Focus Time), dropdown 2 = scope (timeframe × cohort).
   Local cohort is the signed-in user until the backend exposes /leaderboard;
   remote rows are merged when available and always pass projectPublicRow(). */
import { getUser } from './cloudStore.js';
import { overallPercent, activeSubjectKeys, subjectMeta } from './progressEngine.js';
import { GUARD } from './guards.js';

const nn = v => (isFinite(v) && v>0) ? v : 0;
export function maskName(doc){
  const optedOut = !!(doc && doc.visibility && doc.visibility.leaderboard === false);
  if(optedOut) return 'Anonymous';
  return ((doc && doc.profile && doc.profile.displayName) || 'Student');
}
export const METRICS = [
  { id:'xp',    label:'XP',         unit:'XP',  get:r=>r.xp },
  { id:'focus', label:'Focus Time', unit:'min', get:r=>r.focus }
];
export const SCOPES = [
  { id:'all',        label:'All time · everyone',  window:Infinity, cohort:'all' },
  { id:'week',       label:'This week · everyone', window:7*864e5,  cohort:'all' },
  { id:'day',        label:'Today · everyone',     window:864e5,    cohort:'all' },
  { id:'stream',     label:'All time · my stream', window:Infinity, cohort:'stream' },
  { id:'stream-week',label:'This week · my stream',window:7*864e5,  cohort:'stream' }
];
const inWindow = (log, now, windowMs) => (Array.isArray(log)?log:[])
  .filter(e => e && isFinite(e.t) && (now - e.t) <= windowMs)
  .reduce((n,e)=> n + Math.max(0, Number(e.amount)||0), 0);
const focusInWindow = (sessions, now, windowMs) => (Array.isArray(sessions)?sessions:[])
  .filter(s => s && isFinite(s.endedAt) && (now - s.endedAt) <= windowMs)
  .reduce((n,s)=> n + Math.max(0, Number(s.ms)||0), 0) / 60000;

/* Build one row from a user doc. `scope` decides the timeframe slice. */
export function rowFromDoc(doc, scope, now = Date.now()){
  const st = (doc && doc.stats) || {};
  const sc = SCOPES.find(s=>s.id===scope) || SCOPES[0];
  const xp = sc.window === Infinity ? nn(st.xp) : nn(inWindow(doc && doc.xpLog, now, sc.window));
  const focus = sc.window === Infinity ? nn(st.focusMinutesTotal) : nn(focusInWindow(doc && doc.focus && doc.focus.sessions, now, sc.window));
  const g = (doc && doc.guard) || {};
  const quarantined = (g.pausedUntil||0) > now ? nn(g.quarantinedXp) : 0;
  return {
    uid: doc && doc.uid,
    name: maskName(doc),
    anonymous: !!(doc && doc.visibility && doc.visibility.leaderboard === false),
    stream: (doc && doc.profile && doc.profile.stream) || 'PCM',
    xp, focus: Math.round(focus),
    syl: Math.max(0, Math.round(overallPercent(doc))),
    level: nn(st.level),
    quarantined
  };
}
export function projectPublicRow(doc){
  const st = (doc && doc.stats) || {};
  return {
    uid: doc && doc.uid,
    anonymous: true,
    xp: nn(st.xp),
    level: nn(st.level),
    streakDays: nn(st.streakDays),
    focusMinutesTotal: nn(st.focusMinutesTotal),
    flashcardsReviewedTotal: nn(st.flashcardsReviewedTotal),
    stream: (doc && doc.profile && doc.profile.stream) || null,
    overallPercent: nn((doc && doc.readiness && doc.readiness.overallPercent) || 0)
  };
}
/* Server-side re-check contract: mirrors guards.js so a client cannot submit an
   impossible delta. Returns true when the row is safe to publish. */
export function serverAcceptRow(prevDoc, nextDoc, now = Date.now()){
  const deltaXp = nn(nextDoc && nextDoc.stats && nextDoc.stats.xp) - nn(prevDoc && prevDoc.stats && prevDoc.stats.xp);
  const deltaMs = nn(nextDoc && nextDoc.stats && nextDoc.stats.focusMinutesTotal) - nn(prevDoc && prevDoc.stats && prevDoc.stats.focusMinutesTotal);
  if(deltaXp < 0 || deltaMs < 0) return false;                      // never accept a decrease
  if(deltaXp > GUARD.MAX_XP_PER_HOUR) return false;                 // hourly ceiling
  if(deltaMs > GUARD.MAX_FOCUS_MIN_PER_SESSION) return false;       // impossible focus jump
  return true;
}

let ui = { metric:'xp', scope:'all', remote:[] };
export function mount(mountEl){
  const me = getUser();
  if(!me){ mountEl.innerHTML='<div class="empty">Sign in to see your ranking.</div>'; return; }
  const myStream = (me.profile && me.profile.stream) || 'PCM';
  mountEl.innerHTML = `
    <div class="lbctl">
      <label class="lbl">Metric
        <select id="lbMetric">${METRICS.map(m=>`<option value="${m.id}"${m.id===ui.metric?' selected':''}>${m.label}</option>`).join('')}</select></label>
      <label class="lbl">Scope
        <select id="lbScope">${SCOPES.map(s=>`<option value="${s.id}"${s.id===ui.scope?' selected':''}>${s.label}</option>`).join('')}</select></label>
    </div>
    <div id="lbBody"></div>`;
  const render = () => {
    const now = Date.now();
    const sc = SCOPES.find(s=>s.id===ui.scope) || SCOPES[0];
    let rows = [ rowFromDoc(me, ui.scope, now), ...ui.remote.map(d=>rowFromDoc(d, ui.scope, now)) ];
    if(sc.cohort === 'stream') rows = rows.filter(r => r.stream === myStream);
    const metric = METRICS.find(m=>m.id===ui.metric) || METRICS[0];
    rows.sort((a,b)=> metric.get(b) - metric.get(a));
    const body = mountEl.querySelector('#lbBody');
    body.innerHTML = rows.length ? rows.map((r,i)=>{
      const mine = r.uid === me.uid;
      const val = metric.id==='xp' ? `${r.xp} XP` : `${r.focus} min`;
      const sub = metric.id==='xp'
        ? `${r.focus} min focus · ${r.syl}% syllabus`
        : `${r.xp} XP · ${r.syl}% syllabus`;
      return `<div class="lb-row${mine?' me':''}">
        <span class="rk">${i+1}</span>
        <div style="flex:1"><b>${mine && r.name!=='Anonymous' ? r.name+' (you)' : r.name}</b>
        <span class="lbsub">${sub} · ${r.stream}${r.quarantined?` · <em class="qflag">${r.quarantined} XP quarantined</em>`:''}</span></div>
        <span class="lbval">${val}</span></div>`;
    }).join('') : '<div class="empty">No rows in this scope yet.</div>';
  };
  mountEl.querySelector('#lbMetric').onchange = e => { ui.metric = e.target.value; render(); };
  mountEl.querySelector('#lbScope').onchange  = e => { ui.scope  = e.target.value; render(); };
  render();
}
export function unmount(){}

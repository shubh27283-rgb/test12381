/* leaderboard: multi-metric ranking (XP, syllabus %, unique flashcards, verified focus minutes). */
import { getUser } from './cloudStore.js';
import { overallPercent } from './progressEngine.js';
/* Render-side clamps: leaderboard metrics are always finite and >= 0. */
const nn=v=>(isFinite(v)&&v>0)?v:0;
/* Identity masking: opted-out users render as "Anonymous" — displayName and
   avatar never reach the DOM, while rank position and all metrics stay intact. */
export function maskName(doc){
  const optedOut = !!(doc && doc.visibility && doc.visibility.leaderboard === false);
  if(optedOut) return 'Anonymous';
  return ((doc && doc.profile && doc.profile.displayName) || 'Student');
}
export function mount(mountEl){
  const me=getUser();
  if(!me){ mountEl.innerHTML='<div class="empty">Sign in to see your ranking.</div>'; return; }
  // Local cohort only until backend exposes /leaderboard — renders current user against stored snapshot.
  const reviewed=(me.flashcards&&me.flashcards.reviewed)||{};
  const fc=Object.keys(reviewed).reduce((n,d)=>n+Object.keys(reviewed[d]||{}).length,0);
  const mine = maskName(me);
  const rows=[{name:mine==='Anonymous'?'Anonymous (you)':mine+' (you)',
    xp:nn(me.stats&&me.stats.xp), syl:Math.max(0,Math.round(overallPercent(me))),
    fc:nn(fc), focus:nn(me.stats&&me.stats.focusMinutesTotal), me:true}];
  mountEl.innerHTML=rows.map((r,i)=>`<div class="lb-row${r.me?' me':''}">
    <span class="rk">${i+1}</span><div style="flex:1"><b>${r.name}</b>
    <span style="color:var(--muted);font-size:11.5px;display:block">${r.syl}% syllabus · ${r.fc} cards · ${r.focus} min focus</span></div>
    <span style="font-family:var(--fd);font-weight:800">${r.xp} XP</span></div>`).join('');
}
/* Server-side projection contract: any leaderboard row built from a user doc
   MUST go through this so displayName/avatar never reach a public payload. */
export function projectPublicRow(doc){
  const st=(doc&&doc.stats)||{};
  return {
    uid: doc&&doc.uid,
    anonymous: true,                       // server strips identity before persisting/serving
    xp: nn(st.xp),
    streakDays: nn(st.streakDays),
    focusMinutesTotal: nn(st.focusMinutesTotal),
    flashcardsReviewedTotal: nn(st.flashcardsReviewedTotal),
    subjectPercent: nn((doc&&doc.readiness&&doc.readiness.subjectPercent)||0),
    overallPercent: nn((doc&&doc.readiness&&doc.readiness.overallPercent)||0)
  };
}
export function unmount(){}

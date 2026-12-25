/* Default user schema + validation helpers. Cloud-only: no localStorage for progress. */
export function defaultUser(uid, profile){
  return {
    uid,
    profile: { displayName: profile.displayName || 'Student', track: 'CBSE-PCM-NDA', updatedAt: Date.now() },
    stats: { xp:0, streakDays:0, lastActiveDate:null, focusMinutesTotal:0, flashcardsReviewedTotal:0 },
    syllabus: {           // subject -> unitId -> { c: 0..1, updatedAt }
      "042": {}, "043": {}, "041": {}
    },
    qbank: { attemptedIds: [], correctIds: [], pyqAccuracyBySubject: {} },
    readiness: { score:0, lastCalculatedAt:0, cooldownSeconds:900, breakdown:{} },
    focus: { activeSession:null, penaltiesApplied:0, sessions:[] },
    ui: {},               // non-critical local-only prefs (theme etc.)
    visibility: { leaderboard: true }   // privacy toggle: false hides the user from public boards
  };
}
const num=(v,lo,hi,dflt)=> (typeof v==='number' && isFinite(v)) ? Math.min(hi,Math.max(lo,v)) : dflt;
export function validateUser(u){
  const d=defaultUser(u&&u.uid||'', (u&&u.profile)||{});
  const out=Object.assign({},d,u||{});
  out.stats=out.stats||d.stats;
  out.stats.xp=num(out.stats.xp,0,Infinity,0);
  out.stats.streakDays=num(out.stats.streakDays,0,Infinity,0);
  out.stats.focusMinutesTotal=num(out.stats.focusMinutesTotal,0,Infinity,0);
  out.stats.flashcardsReviewedTotal=num(out.stats.flashcardsReviewedTotal,0,Infinity,0);
  out.readiness=out.readiness||d.readiness;
  // 15-minute minimum cooldown is enforced at validation level, not just in the UI gate.
  out.readiness.cooldownSeconds=num(out.readiness.cooldownSeconds,900,86400,900);
  out.focus=out.focus||d.focus;
  out.focus.penaltiesApplied=num(out.focus.penaltiesApplied,0,Infinity,0);
  // non-negative floor for every numeric stat, regardless of write path
  if(!Array.isArray(out.badges)) out.badges=[];
  if(typeof out.stats.xp!=='number'||!isFinite(out.stats.xp)||out.stats.xp<0) out.stats.xp=0;
  if(typeof out.stats.streakDays!=='number'||!isFinite(out.stats.streakDays)||out.stats.streakDays<0) out.stats.streakDays=0;
  if(typeof out.stats.focusMinutesTotal!=='number'||!isFinite(out.stats.focusMinutesTotal)||out.stats.focusMinutesTotal<0) out.stats.focusMinutesTotal=0;
  if(typeof out.stats.flashcardsReviewedTotal!=='number'||!isFinite(out.stats.flashcardsReviewedTotal)||out.stats.flashcardsReviewedTotal<0) out.stats.flashcardsReviewedTotal=0;
  if(out.readiness&&typeof out.readiness==='object'){
    if(typeof out.readiness.score!=='number'||!isFinite(out.readiness.score)) out.readiness.score=0;
    if(out.readiness.score<0) out.readiness.score=0;
  }
  if(out.visibility&&typeof out.visibility==='object'&&!Array.isArray(out.visibility)){
    out.visibility.leaderboard=out.visibility.leaderboard!==false; // default true; only explicit false opts out
  }
  return out;
}
export function clampC(v){ return Math.min(1, Math.max(0, Number(v)||0)); }

/* Render-side guard: never display a negative metric. */
export function clampNonNeg(v){ const n=Number(v); return (isFinite(n)&&n>0)?n:0; }

/* Focus Mode early-exit validation guard. Single source of truth for the
   grace rule, shared by the UI and any server-side re-check.
   Returns the XP delta that MUST be applied (caller clamps at 0) and
   whether a penalty must be counted. */
export const FOCUS_GRACE_MS = 30000;
export const FOCUS_EARLY_EXIT_PENALTY_XP = 25;
export function validateFocusExit(durMs){
  const d = num(durMs, 0, Infinity, 0);
  if(d <= FOCUS_GRACE_MS) return { withinGrace: true, penalty: false, xpDelta: 0 };
  return { withinGrace: false, penalty: true, xpDelta: -FOCUS_EARLY_EXIT_PENALTY_XP };
}
/* Applies the validated exit to a user doc atomically (XP never goes below 0). */
export function applyFocusExit(user, durMs){
  const v = validateFocusExit(durMs);
  if(!v.penalty) return v;
  user.stats.xp = Math.max(0, (user.stats.xp || 0) + v.xpDelta);
  user.focus.penaltiesApplied = (user.focus.penaltiesApplied || 0) + 1;
  return v;
}

/* guards.js — anti-exploit XP / focus guardrails.
   Single tunable constants block + pure validation helpers shared by the UI,
   the store write-path and (mirrored in) firestore.rules / server re-check. */

export const clampC = v => Math.min(1, Math.max(0, Number(v)||0));

export const GUARD = {
  MAX_XP_PER_MIN: 120,        // rolling 60s XP cap
  MAX_XP_PER_HOUR: 900,       // rolling 60min XP cap
  MAX_LEVELS_PER_WINDOW: 1,   // level-ups allowed inside LEVEL_WINDOW_MS (reachable: 120xp/min*5min=600xp=2lvls)
  LEVEL_WINDOW_MS: 5*60*1000, // velocity window for level progression
  COOLDOWN_MS: 10*60*1000,    // XP pause duration after a breach
  LOG_WINDOW_MS: 60*60*1000,  // rolling window kept for velocity math
  LOG_MAX: 400,               // append-only log cap (oldest trimmed)
  MAX_XP_PER_EVENT: 60,       // sanity ceiling for a single award
  XP_PER_LEVEL: 250,          // level curve
  HEARTBEAT_MS: 20000,        // focus heartbeat interval
  HEARTBEAT_GRACE_MS: 45000,  // tolerated gap (short glances / backgrounding)
  MIN_FOCUS_GRANT_MS: 60000,  // sessions shorter than this never grant XP
  MAX_CATCHUP_MS: 5*60*1000,  // clamp for clock-skew / offline catch-up
  MAX_FOCUS_MIN_PER_SESSION: 240,
  SCHEMA_VERSION: 3
};
export const GUARD_MESSAGE = 'XP paused — activity rate exceeded. Awards resume in ';
export const levelFor = xp => Math.floor(Math.max(0, xp||0) / GUARD.XP_PER_LEVEL);
export const levelProgress = xp => (Math.max(0,xp||0) % GUARD.XP_PER_LEVEL) / GUARD.XP_PER_LEVEL;

/* ---------- rolling-window helpers ---------- */
export function pruneLog(log, now){
  const cut = now - GUARD.LOG_WINDOW_MS;
  const kept = (Array.isArray(log)?log:[]).filter(e => e && isFinite(e.t) && e.t >= cut);
  return kept.length > GUARD.LOG_MAX ? kept.slice(kept.length - GUARD.LOG_MAX) : kept;
}
export function xpInWindow(log, now, windowMs){
  return pruneLog(log, now).reduce((n,e) => (now - e.t <= windowMs ? n + Math.max(0, e.amount||0) : n), 0);
}
export function levelsInWindow(log, now, windowMs){
  return pruneLog(log, now).filter(e => e.type==='level' && now - e.t <= windowMs).length;
}

/* Read-only view of the guard state for UI (never mutates). */
export function guardStatus(user, now = Date.now()){
  const g = (user && user.guard) || {};
  const log = (user && user.xpLog) || [];
  const pausedUntil = Math.max(0, Number(g.pausedUntil)||0);
  return {
    paused: pausedUntil > now,
    pausedUntil,
    remainingMs: Math.max(0, pausedUntil - now),
    xpLastMin: xpInWindow(log, now, 60000),
    xpLastHour: xpInWindow(log, now, GUARD.LOG_WINDOW_MS),
    levelsInWindow: levelsInWindow(log, now, GUARD.LEVEL_WINDOW_MS),
    breaches: Math.max(0, Number(g.breaches)||0),
    quarantinedXp: Math.max(0, Number(g.quarantinedXp)||0),
    maxXpPerMin: GUARD.MAX_XP_PER_MIN,
    maxXpPerHour: GUARD.MAX_XP_PER_HOUR
  };
}

/* Core decision: may this award land? Returns {allowed, reason, quarantined}.
   A breach pauses XP and quarantines the delta from leaderboard submission. */
export function evaluateAward(user, amount, now = Date.now()){
  const amt = Math.max(0, Math.min(GUARD.MAX_XP_PER_EVENT, Number(amount)||0));
  const g = user.guard = user.guard || { pausedUntil:0, breaches:0, quarantinedXp:0, lastBreachAt:0, reason:null };
  user.xpLog = pruneLog(user.xpLog, now);
  const st = guardStatus(user, now);
  if(st.paused) return { allowed:false, reason:'cooldown', quarantined:amt, remainingMs:st.remainingMs, amount:0 };

  const wouldMin  = st.xpLastMin  + amt > GUARD.MAX_XP_PER_MIN;
  const wouldHour = st.xpLastHour + amt > GUARD.MAX_XP_PER_HOUR;
  const newLevels = levelFor(user.stats.xp + amt) - levelFor(user.stats.xp);
  const wouldLvl  = (st.levelsInWindow + newLevels) > GUARD.MAX_LEVELS_PER_WINDOW;
  if(wouldMin || wouldHour || wouldLvl){
    // Level velocity is reported first when it is the binding constraint, so a
    // single large award cannot mask a level-progression breach behind the
    // per-minute cap.
    const reason = wouldLvl ? 'level-velocity' : wouldMin ? 'velocity-per-minute' : 'velocity-per-hour';
    g.pausedUntil = now + GUARD.COOLDOWN_MS;
    g.breaches = (g.breaches||0) + 1;
    g.quarantinedXp = (g.quarantinedXp||0) + amt;
    g.lastBreachAt = now;
    g.reason = reason;
    return { allowed:false, reason, quarantined:amt, remainingMs:GUARD.COOLDOWN_MS, amount:0 };
  }
  return { allowed:true, reason:null, quarantined:0, amount:amt };
}

/* The ONLY sanctioned way to add XP. Appends to the immutable xpLog and
   recomputes stats.xp from the log — a hand-edited total cannot survive. */
export function awardXp(user, amount, source='unknown', now = Date.now()){
  const d = evaluateAward(user, amount, now);
  if(!d.allowed) return d;
  user.xpLog = pruneLog(user.xpLog, now);
  const before = levelFor(user.stats.xp);
  user.xpLog.push({ t: now, amount: d.amount, type:'xp', source });
  user.stats.xp = Math.max(0, (user.stats.xp||0) + d.amount);
  const after = levelFor(user.stats.xp);
  if(after > before){
    user.xpLog.push({ t: now, amount: 0, type:'level', source, level: after });
    user.stats.level = after;
  }
  return d;
}
/* Penalties are logged (negative), never throttled, and clamp at 0. */
export function penaliseXp(user, amount, source='penalty', now = Date.now()){
  const amt = Math.max(0, Math.min(GUARD.MAX_XP_PER_EVENT, Number(amount)||0));
  user.xpLog = pruneLog(user.xpLog, now);
  user.xpLog.push({ t: now, amount: -amt, type:'penalty', source });
  user.stats.xp = Math.max(0, (user.stats.xp||0) - amt);
  user.stats.level = levelFor(user.stats.xp);
  return amt;
}
/* Totals are derived from the append-only log, not trusted from the raw doc. */
export function recomputeFromLogs(user, now = Date.now()){
  const log = pruneLog(user.xpLog, now);
  const sum = log.filter(e => e.type!=='level').reduce((n,e)=>n+(Number(e.amount)||0), 0);
  const sessions = Array.isArray(user.focus.sessions) ? user.focus.sessions : [];
  const focusMs = sessions.reduce((n,s)=>n + Math.max(0, Math.min(GUARD.MAX_CATCHUP_MS*12, (Number(s.ms)||0))), 0);
  return { xpFromLog: Math.max(0, sum), focusMsFromLog: focusMs, entries: log.length };
}
/* Focus-session integrity: monotonic timestamps, bounded durations, catch-up clamp. */
export function validateSession(startedAt, endedAt, now = Date.now()){
  const s = Number(startedAt), e = Number(endedAt);
  if(!isFinite(s) || !isFinite(e)) return { ok:false, reason:'non-numeric-timestamp', ms:0 };
  if(s <= 0 || e <= 0)             return { ok:false, reason:'impossible-timestamp', ms:0 };
  if(e < s)                        return { ok:false, reason:'negative-duration', ms:0 };
  if(s > now + GUARD.MAX_CATCHUP_MS) return { ok:false, reason:'future-timestamp', ms:0 };
  let ms = e - s;
  const skewed = ms > GUARD.MAX_CATCHUP_MS;
  if(skewed) ms = GUARD.MAX_CATCHUP_MS;          // clamp offline / clock-skewed catch-up
  return { ok:true, ms, clamped: skewed, reason: skewed ? 'clamped-catchup' : null };
}
/* Heartbeat ledger: a gap larger than the grace window voids the grant. */
export function heartbeatIntegrity(session, now = Date.now()){
  const beats = (session && Array.isArray(session.beats)) ? session.beats : [];
  if(beats.length < 2) return { ok:false, reason:'no-heartbeats', activeMs:0 };
  let active = 0, gaps = 0;
  for(let i=1;i<beats.length;i++){
    const d = beats[i]-beats[i-1];
    if(!isFinite(d) || d < 0) return { ok:false, reason:'non-monotonic-beats', activeMs:0 };
    if(d <= GUARD.HEARTBEAT_GRACE_MS) active += d; else gaps++;
  }
  return { ok: active >= GUARD.MIN_FOCUS_GRANT_MS, reason: gaps? 'idle-gaps':'ok', activeMs: active, gaps };
}

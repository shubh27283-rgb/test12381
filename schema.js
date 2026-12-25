/* schema.js — default user schema + validation helpers.
   SCHEMA v3: adds profile.stream, guard/xpLog (append-only), revision stages,
   per-chapter revision state and focus session ledger. Cloud-only: no
   localStorage for progress; ui{} is the sole local-only bucket. */
import { GUARD, levelFor, pruneLog, recomputeFromLogs } from './guards.js';

export const SCHEMA_VERSION = GUARD.SCHEMA_VERSION;
export const DEFAULT_STAGES = [
  { id:'read',  label:'Read / Notes',  xp:5  },
  { id:'rev1',  label:'Revision 1',    xp:8  },
  { id:'rev2',  label:'Revision 2',    xp:12 },
  { id:'dpp',   label:'DPP / Numericals', xp:10 },
  { id:'pyq',   label:'PYQ Solved',    xp:15 }
];
/* Board subjects + dedicated-stream subjects, so a stream switch never
   produces an empty syllabus map. */
const SUBJECT_KEYS = ['042','043','041','JEE-PHY','JEE-CHE','JEE-MAT','NEET-BIO','NEET-PHY','NEET-CHE'];

export function defaultUser(uid, profile){
  const p = profile || {};
  const syllabus = {}; SUBJECT_KEYS.forEach(k => syllabus[k] = {});
  return {
    schemaVersion: SCHEMA_VERSION,
    uid,
    profile: {
      displayName: p.displayName || 'Student',
      email: p.email || null,
      stream: p.stream || 'PCM',            // PCB | PCM | JEE | NEET
      track: p.track || 'CBSE-PCM-NDA',
      userSubjects: p.userSubjects || ['042','043','041'], // drives the PYQ module
      updatedAt: Date.now()
    },
    stats: { xp:0, level:0, streakDays:0, lastActiveDate:null,
             focusMinutesTotal:0, flashcardsReviewedTotal:0 },
    syllabus,
    revision: {                       // per-chapter custom revision stages
      stages: DEFAULT_STAGES.map(s=>({...s})),
      chapters: {}                    // "subject|unitId|chapter" -> { stageId:{done,at} }
    },
    qbank: { attemptedIds: [], correctIds: [], pyqAccuracyBySubject: {} },
    readiness: { score:0, lastCalculatedAt:0, cooldownSeconds:900, breakdown:{} },
    focus: { activeSession:null, penaltiesApplied:0, sessions:[] },
    guard: { pausedUntil:0, breaches:0, quarantinedXp:0, lastBreachAt:0, reason:null },
    xpLog: [],                        // append-only ledger: {t, amount, type, source}
    ui: {},                           // non-critical local-only prefs (theme etc.)
    visibility: { leaderboard: true }
  };
}
const num=(v,lo,hi,dflt)=> (typeof v==='number' && isFinite(v)) ? Math.min(hi,Math.max(lo,v)) : dflt;
const str=(v,max)=> (typeof v==='string' ? v.slice(0,max) : '');

export function validateUser(u){
  const d = defaultUser(u && u.uid || '', (u && u.profile) || {});
  const out = Object.assign({}, d, u || {});
  out.schemaVersion = SCHEMA_VERSION;

  out.profile = Object.assign({}, d.profile, out.profile || {});
  out.profile.stream = ['PCB','PCM','JEE','NEET'].includes(out.profile.stream) ? out.profile.stream : 'PCM';
  if(!Array.isArray(out.profile.userSubjects) || !out.profile.userSubjects.length)
    out.profile.userSubjects = d.profile.userSubjects;
  out.profile.userSubjects = out.profile.userSubjects.filter(s=>SUBJECT_KEYS.includes(s)).slice(0,12);
  if(!out.profile.userSubjects.length) out.profile.userSubjects = d.profile.userSubjects;

  out.stats = Object.assign({}, d.stats, out.stats || {});
  out.stats.xp = num(out.stats.xp, 0, 1e9, 0);
  out.stats.streakDays = num(out.stats.streakDays, 0, 1e6, 0);
  out.stats.focusMinutesTotal = num(out.stats.focusMinutesTotal, 0, 1e7, 0);
  out.stats.flashcardsReviewedTotal = num(out.stats.flashcardsReviewedTotal, 0, 1e7, 0);
  out.stats.level = levelFor(out.stats.xp);

  out.syllabus = (out.syllabus && typeof out.syllabus==='object') ? out.syllabus : {};
  SUBJECT_KEYS.forEach(k => { out.syllabus[k] = (out.syllabus[k] && typeof out.syllabus[k]==='object') ? out.syllabus[k] : {}; });

  // --- revision stages: sanitise ids/labels/xp, cap count ---
  out.revision = Object.assign({}, d.revision, out.revision || {});
  let stages = Array.isArray(out.revision.stages) ? out.revision.stages : d.revision.stages;
  stages = stages.slice(0, 12).map((s,i)=>({
    id: str(s && s.id, 24).replace(/[^\w-]/g,'') || ('stage'+i),
    label: str(s && s.label, 40) || ('Stage '+(i+1)),
    xp: num(s && s.xp, 0, 50, 5)
  }));
  out.revision.stages = stages.length ? stages : d.revision.stages.map(s=>({...s}));
  const validStage = new Set(out.revision.stages.map(s=>s.id));
  const chapters = (out.revision.chapters && typeof out.revision.chapters==='object') ? out.revision.chapters : {};
  const cleanCh = {};
  Object.keys(chapters).slice(0, 4000).forEach(k=>{
    const v = chapters[k]; if(!v || typeof v!=='object') return;
    const row = {};
    Object.keys(v).forEach(sid=>{
      if(!validStage.has(sid)) return;
      row[sid] = { done: v[sid] && v[sid].done === true, at: num(v[sid] && v[sid].at, 0, 4e12, 0) };
    });
    cleanCh[str(k,120)] = row;
  });
  out.revision.chapters = cleanCh;

  out.qbank = Object.assign({}, d.qbank, out.qbank || {});
  if(!Array.isArray(out.qbank.attemptedIds)) out.qbank.attemptedIds = [];
  if(!Array.isArray(out.qbank.correctIds)) out.qbank.correctIds = [];
  out.qbank.attemptedIds = out.qbank.attemptedIds.filter(x=>typeof x==='string').slice(0,5000);
  out.qbank.correctIds = out.qbank.correctIds.filter(x=>typeof x==='string').slice(0,5000);
  if(!out.qbank.pyqAccuracyBySubject || typeof out.qbank.pyqAccuracyBySubject!=='object') out.qbank.pyqAccuracyBySubject = {};

  out.readiness = Object.assign({}, d.readiness, out.readiness || {});
  out.readiness.cooldownSeconds = num(out.readiness.cooldownSeconds, 900, 86400, 900);
  out.readiness.score = num(out.readiness.score, 0, 100, 0);
  out.readiness.lastCalculatedAt = num(out.readiness.lastCalculatedAt, 0, 4e12, 0);

  out.focus = Object.assign({}, d.focus, out.focus || {});
  out.focus.penaltiesApplied = num(out.focus.penaltiesApplied, 0, 1e6, 0);
  if(!Array.isArray(out.focus.sessions)) out.focus.sessions = [];
  out.focus.sessions = out.focus.sessions.slice(-500).map(s=>({
    startedAt: num(s && s.startedAt, 0, 4e12, 0),
    endedAt:   num(s && s.endedAt,   0, 4e12, 0),
    ms:        num(s && s.ms,        0, 24*3600*1000, 0),
    minutes:   num(s && s.minutes,   0, 1440, 0),
    completed: !!(s && s.completed),
    penalty:   !!(s && s.penalty),
    beats: Array.isArray(s && s.beats) ? s.beats.filter(b=>isFinite(b)).slice(-600) : []
  }));
  out.focus.activeSession = (out.focus.activeSession && typeof out.focus.activeSession==='object') ? out.focus.activeSession : null;

  // --- guard + append-only XP ledger ---
  out.guard = Object.assign({}, d.guard, out.guard || {});
  out.guard.pausedUntil = num(out.guard.pausedUntil, 0, 4e12, 0);
  out.guard.breaches = num(out.guard.breaches, 0, 1e6, 0);
  out.guard.quarantinedXp = num(out.guard.quarantinedXp, 0, 1e9, 0);
  out.guard.lastBreachAt = num(out.guard.lastBreachAt, 0, 4e12, 0);
  const log = Array.isArray(out.xpLog) ? out.xpLog : [];
  out.xpLog = pruneLog(log.map(e=>({
    t: num(e && e.t, 0, 4e12, 0),
    amount: num(e && e.amount, -GUARD.MAX_XP_PER_EVENT, GUARD.MAX_XP_PER_EVENT, 0),
    type: ['xp','level','penalty'].includes(e && e.type) ? e.type : 'xp',
    source: str(e && e.source, 40) || 'unknown'
  })), Date.now());

  // Derivations from the ledger win over client-overwritten totals.
  const r = recomputeFromLogs(out);
  if(r.xpFromLog > 0) out.stats.xp = Math.min(out.stats.xp, r.xpFromLog);
  out.stats.level = levelFor(out.stats.xp);
  const focusFromSessions = Math.round(r.focusMsFromLog/60000);
  if(focusFromSessions > 0) out.stats.focusMinutesTotal = Math.min(out.stats.focusMinutesTotal, focusFromSessions);

  if(!Array.isArray(out.badges)) out.badges = [];
  if(out.visibility && typeof out.visibility==='object' && !Array.isArray(out.visibility))
    out.visibility.leaderboard = out.visibility.leaderboard !== false;
  return out;
}
export function clampC(v){ return Math.min(1, Math.max(0, Number(v)||0)); }
export function clampNonNeg(v){ const n=Number(v); return (isFinite(n)&&n>0)?n:0; }

/* Focus Mode early-exit validation guard (unchanged contract). */
export const FOCUS_GRACE_MS = 30000;
export const FOCUS_EARLY_EXIT_PENALTY_XP = 25;
export function validateFocusExit(durMs){
  const d = num(durMs, 0, Infinity, 0);
  if(d <= FOCUS_GRACE_MS) return { withinGrace:true, penalty:false, xpDelta:0 };
  return { withinGrace:false, penalty:true, xpDelta: -FOCUS_EARLY_EXIT_PENALTY_XP };
}
export function applyFocusExit(user, durMs){
  const v = validateFocusExit(durMs);
  if(!v.penalty) return v;
  user.stats.xp = Math.max(0, (user.stats.xp||0) + v.xpDelta);
  user.focus.penaltiesApplied = (user.focus.penaltiesApplied||0) + 1;
  return v;
}

/* Default user schema + validation helpers. */
export function defaultUser(uid, profile = {}) {
  return {
    uid,
    profile: {
      displayName: profile.displayName || "Student",
      email: profile.email || "",
      track: "CBSE-PCM-NDA",
      stream: "",
      subjects: [],
      customSubjects: [],
      onboardingComplete: false,
      updatedAt: Date.now(),
    },
    stats: {
      xp: 0,
      streakDays: 0,
      lastActiveDate: null,
      focusMinutesTotal: 0,
      flashcardsReviewedTotal: 0,
    },
    syllabus: { "042": {}, "043": {}, "041": {} },
    qbank: { attemptedIds: [], correctIds: [], pyqAccuracyBySubject: {} },
    readiness: { score: 0, lastCalculatedAt: 0, cooldownSeconds: 900, breakdown: {} },
    focus: { activeSession: null, penaltiesApplied: 0, sessions: [] },
    ui: { theme: "light", palette: "indigo" },
    visibility: { leaderboard: true },
  };
}

const num = (v, lo, hi, dflt) =>
  typeof v === "number" && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;

export function validateUser(u) {
  const d = defaultUser((u && u.uid) || "", (u && u.profile) || {});
  const out = Object.assign({}, d, u || {});
  out.profile = Object.assign({}, d.profile, (u && u.profile) || {});
  out.profile.stream = typeof out.profile.stream === "string" ? out.profile.stream : "";
  out.profile.subjects = Array.isArray(out.profile.subjects) ? out.profile.subjects : [];
  out.profile.customSubjects = Array.isArray(out.profile.customSubjects) ? out.profile.customSubjects : [];
  out.profile.onboardingComplete = Boolean(out.profile.onboardingComplete);

  out.stats = Object.assign({}, d.stats, out.stats || {});
  out.stats.xp = num(out.stats.xp, 0, Infinity, 0);
  out.stats.streakDays = num(out.stats.streakDays, 0, Infinity, 0);
  out.stats.focusMinutesTotal = num(out.stats.focusMinutesTotal, 0, Infinity, 0);
  out.stats.flashcardsReviewedTotal = num(out.stats.flashcardsReviewedTotal, 0, Infinity, 0);

  out.readiness = Object.assign({}, d.readiness, out.readiness || {});
  out.readiness.cooldownSeconds = num(out.readiness.cooldownSeconds, 900, 86400, 900);
  out.readiness.score = num(out.readiness.score, 0, 100, 0);

  out.focus = Object.assign({}, d.focus, out.focus || {});
  out.focus.penaltiesApplied = num(out.focus.penaltiesApplied, 0, Infinity, 0);
  out.focus.sessions = Array.isArray(out.focus.sessions) ? out.focus.sessions : [];

  if (!Array.isArray(out.badges)) out.badges = [];
  if (!out.visibility || typeof out.visibility !== "object" || Array.isArray(out.visibility)) {
    out.visibility = { leaderboard: true };
  } else {
    out.visibility.leaderboard = out.visibility.leaderboard !== false;
  }
  return out;
}

export function clampC(v) { return Math.min(1, Math.max(0, Number(v) || 0)); }
export function clampNonNeg(v) { const n = Number(v); return isFinite(n) && n > 0 ? n : 0; }

export const FOCUS_GRACE_MS = 30000;
export const FOCUS_EARLY_EXIT_PENALTY_XP = 25;
export function validateFocusExit(durMs) {
  const d = num(durMs, 0, Infinity, 0);
  if (d <= FOCUS_GRACE_MS) return { withinGrace: true, penalty: false, xpDelta: 0 };
  return { withinGrace: false, penalty: true, xpDelta: -FOCUS_EARLY_EXIT_PENALTY_XP };
}
export function applyFocusExit(user, durMs) {
  const v = validateFocusExit(durMs);
  if (!v.penalty) return v;
  user.stats.xp = Math.max(0, (user.stats.xp || 0) + v.xpDelta);
  user.focus.penaltiesApplied = (user.focus.penaltiesApplied || 0) + 1;
  return v;
}

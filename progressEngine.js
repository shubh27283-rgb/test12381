/* progressEngine: weighted subject + overall aggregation. */
import { clampC } from "./schema.js";

let SYL = null;
let SW = { "042": 1, "043": 1, "041": 1 };

export async function initData() {
  try {
    const res = await fetch("./syllabus.json");
    SYL = res.ok ? await res.json() : {};
  } catch { SYL = {}; }
  try {
    const wRes = await fetch("./subjectWeights.json");
    if (wRes.ok) {
      const parsed = await wRes.json();
      SW = parsed.subjectWeights || parsed || SW;
    }
  } catch {}
}

export function syllabusData() { return SYL; }

function activeSubjectKeys(user) {
  const all = Object.keys(SYL || {});
  const chosen = user && user.profile && Array.isArray(user.profile.subjects) && user.profile.subjects.length
    ? user.profile.subjects.filter((k) => SYL && SYL[k])
    : null;
  return chosen && chosen.length ? chosen : all;
}

export function subjectPercent(user, subj) {
  const units = (SYL && SYL[subj] && SYL[subj].units) || [];
  const prog = (user && user.syllabus && user.syllabus[subj]) || {};
  let num = 0, den = 0;
  for (const u of units) {
    const w = Math.max(0, Number(u.w) || 1);
    den += w;
    num += w * clampC((prog[u.id] || {}).c);
  }
  return den > 0 ? (num / den) * 100 : 0;
}

export function overallPercent(user) {
  const keys = activeSubjectKeys(user);
  let num = 0, den = 0;
  for (const s of keys) {
    const w = Math.max(0, Number(SW[s]) || 1);
    den += w;
    num += w * subjectPercent(user, s);
  }
  return den > 0 ? num / den : 0;
}

export function breakdown(user) {
  const out = {};
  for (const s of activeSubjectKeys(user)) {
    out[s] = {
      name: (SYL[s] && SYL[s].name) || s,
      pct: Math.round(subjectPercent(user, s) * 10) / 10,
    };
  }
  return out;
}

export function setUnitCompletion(user, subj, unitId, c) {
  user.syllabus = user.syllabus || {};
  user.syllabus[subj] = user.syllabus[subj] || {};
  user.syllabus[subj][unitId] = { c: clampC(c), updatedAt: Date.now() };
}

export function resetSubject(user, subj) {
  user.syllabus = user.syllabus || {};
  user.syllabus[subj] = {};
}

/* readiness: score calculation + cooldown enforcement. */
import { overallPercent, breakdown } from "./progressEngine.js";
import { getUser, update } from "./cloudStore.js";
import { toast } from "./toast.js";

const MIN_COOLDOWN_MS = 15 * 60 * 1000;

export function canRecalculate(user) {
  const last = (user && user.readiness && user.readiness.lastCalculatedAt) || 0;
  const cd = Math.max(MIN_COOLDOWN_MS, ((user && user.readiness && user.readiness.cooldownSeconds) || 900) * 1000);
  const elapsed = Date.now() - last;
  return { allowed: elapsed >= cd, remainingMs: Math.max(0, cd - elapsed) };
}

export function validateRecalc(user) { return canRecalculate(user).allowed; }

export function liveReadiness(user) {
  if (!user) return { score: 0, breakdown: {} };
  const saved = user.readiness && user.readiness.breakdown && Object.keys(user.readiness.breakdown).length;
  if (saved) return { score: user.readiness.score || 0, breakdown: user.readiness.breakdown };
  return { score: Math.round(overallPercent(user)), breakdown: breakdown(user) };
}

export async function recalculate() {
  const user = getUser();
  if (!user) return null;
  if (!validateRecalc(user)) {
    toast("Readiness on cooldown — try again later");
    return null;
  }
  const s = overallPercent(user);
  const bd = breakdown(user);
  await update((u) => {
    u.readiness = u.readiness || { cooldownSeconds: 900 };
    u.readiness.score = Math.max(0, Math.round(s));
    u.readiness.breakdown = bd;
    u.readiness.lastCalculatedAt = Date.now();
  });
  return Math.round(s);
}

export function countdownParts(ms) {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return { m: Math.floor(s / 60), s: s % 60, label: s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s` };
}

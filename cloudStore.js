/* cloudStore: local mirror + optional remote sync without destructive rollback. */
import { validateUser, defaultUser } from "./schema.js";

const BACKEND = { type: "none", endpoint: "", apiKey: "", idToken: "" };
const listeners = new Set();
let current = null;
let saving = false;

const mirrorKey = (uid) => `kognis_mirror_${uid}`;
const dirtyKey = (uid) => `kognis_dirty_${uid}`;

export function configureStore(cfg = {}) {
  BACKEND.type = cfg.type || "none";
  BACKEND.endpoint = (cfg.endpoint || "").replace(/\/+$/, "");
  BACKEND.apiKey = cfg.apiKey || "";
  BACKEND.idToken = cfg.idToken || "";
  return { configured: BACKEND.type !== "none" && !!BACKEND.endpoint };
}

export function setAuthToken(idToken) { BACKEND.idToken = idToken || ""; }
export function userPath(uid) { return "/users/" + encodeURIComponent(uid) + ".json"; }
export function getUser() { return current; }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach((fn) => fn(current)); }

export function setStatus(s, err) {
  const el = document.getElementById("syncStatus");
  if (el) { el.textContent = s; el.classList.toggle("err", !!err); }
}

function readMirror(uid) {
  try { return JSON.parse(localStorage.getItem(mirrorKey(uid)) || "null"); } catch { return null; }
}
function writeMirror(uid, doc, dirty = false) {
  try {
    localStorage.setItem(mirrorKey(uid), JSON.stringify(doc));
    if (dirty) localStorage.setItem(dirtyKey(uid), "1");
    else localStorage.removeItem(dirtyKey(uid));
  } catch {}
}

async function rest(path, opts = {}) {
  if (BACKEND.type === "none" || !BACKEND.endpoint) throw new Error("backend-not-configured");
  const bearer = BACKEND.idToken || BACKEND.apiKey;
  const res = await fetch(BACKEND.endpoint + path, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(bearer ? { Authorization: "Bearer " + bearer } : {}),
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) throw new Error("http " + res.status);
  return res.json();
}

export async function loadUser(uid, profile = {}) {
  setStatus("Syncing…");
  const localRaw = readMirror(uid);
  const isDirty = !!localStorage.getItem(dirtyKey(uid));

  if (localRaw) {
    current = validateUser({
      ...localRaw,
      uid,
      profile: {
        ...localRaw.profile,
        ...profile,
        displayName: localRaw.profile?.displayName || profile.displayName || "Student",
      },
    });
    emit();
  }

  try {
    const remote = await rest(userPath(uid), { method: "GET" });
    const remoteDoc = validateUser(remote && remote.uid ? remote : defaultUser(uid, profile));
    if (isDirty && current && (current.profile?.updatedAt || 0) > (remoteDoc.profile?.updatedAt || 0)) {
      await rest(userPath(uid), { method: "PUT", body: JSON.stringify(current) });
      writeMirror(uid, current, false);
      setStatus("Saved");
    } else {
      current = remoteDoc;
      writeMirror(uid, current, false);
      setStatus("Saved");
    }
  } catch {
    if (!current) current = defaultUser(uid, profile);
    writeMirror(uid, current, BACKEND.type !== "none" && !!BACKEND.endpoint);
    setStatus(BACKEND.type === "none" ? "Local mode (no DB)" : "Offline queued", BACKEND.type !== "none");
  }
  emit();
  return current;
}

export async function update(mutator) {
  if (!current) return;
  mutator(current);
  current.profile = current.profile || {};
  current.profile.updatedAt = Date.now();
  writeMirror(current.uid, current, true);
  emit();

  if (BACKEND.type === "none" || !BACKEND.endpoint) {
    setStatus("Local mode (no DB)");
    return;
  }

  setStatus("Syncing…");
  saving = true;
  try {
    await rest(userPath(current.uid), { method: "PUT", body: JSON.stringify(current) });
    writeMirror(current.uid, current, false);
    setStatus("Saved");
  } catch {
    setStatus("Offline queued", true);
  } finally {
    saving = false;
  }
}

export function clearLocalMirror(uid) {
  if (!uid) return;
  try {
    localStorage.removeItem(mirrorKey(uid));
    localStorage.removeItem(dirtyKey(uid));
  } catch {}
}

export function isSaving() { return saving; }

export async function setLeaderboardVisibility(visible) {
  return update((u) => {
    u.visibility = u.visibility || { leaderboard: true };
    u.visibility.leaderboard = visible !== false;
  });
}

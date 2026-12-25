/* Google Identity Services sign-in lifecycle. No guest mode. */
import { loadUser, setAuthToken, setStatus } from "./cloudStore.js";
import { googleClientId as FALLBACK_CLIENT_ID } from "./config.js";

function loadGsiScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();
    const existing = document.querySelector('script[src*="accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("GSI script failed to load")));
      return;
    }
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true; s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("GSI script failed to load"));
    document.head.appendChild(s);
  });
}

let CLIENT_ID = "";
export function configureAuth(cfg = {}) {
  CLIENT_ID = typeof cfg.clientId === "string" ? cfg.clientId.trim() : "";
  return { clientIdConfigured: !!CLIENT_ID };
}

let idToken = null, profile = null;

export function initAuth(onAuthed, onSignedOut) {
  const btnHost = document.getElementById("gsiBtn");
  if (!CLIENT_ID) CLIENT_ID = (FALLBACK_CLIENT_ID || "").trim();
  if (!CLIENT_ID) {
    setStatus("Local mode — no Google clientId", false);
    if (btnHost) {
      btnHost.innerHTML =
        '<p class="hint">Google client ID not set in <code>window.KOGNIS_CONFIG.clientId</code>. You can still paste your OAuth Web client ID into <code>index.html</code>.</p>';
    }
    return;
  }

  loadGsiScript()
    .then(() => {
      if (!window.google?.accounts?.id) throw new Error("GSI SDK did not initialize");
      window.google.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: async (resp) => {
          idToken = resp.credential;
          setAuthToken(idToken);
          try {
            const payload = JSON.parse(atob(idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
            profile = { displayName: payload.name || payload.email, email: payload.email, sub: payload.sub };
            await loadUser(payload.sub, profile);
            onAuthed(profile);
          } catch {
            setStatus("Sign-in failed", true);
          }
        },
      });
      if (btnHost) window.google.accounts.id.renderButton(btnHost, { theme: "outline", size: "large", text: "signin_with" });
    })
    .catch((e) => {
      setStatus("Auth unavailable: " + e.message, true);
      if (btnHost) btnHost.innerHTML = '<p class="hint">Sign-in unavailable: Google Identity Services failed to load.</p>';
    });
}

export async function signOut(onSignedOut) {
  try {
    if (window.google?.accounts?.id) window.google.accounts.id.disableAutoSelect();
  } catch {}
  idToken = null;
  profile = null;
  setAuthToken("");
  if (typeof onSignedOut === "function") onSignedOut();
  else location.reload();
}

export function getProfile() { return profile; }

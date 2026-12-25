/* app.js — bootstrapper, auth gate -> stream setup -> dashboard controller. */
import { initAuth, configureAuth, signOut } from "./googleAuth.js";
import { getUser, subscribe, update, configureStore, setLeaderboardVisibility, clearLocalMirror } from "./cloudStore.js";
import { appConfig } from "./config.js";
import { initData, overallPercent } from "./progressEngine.js";
import { mount as mountFC, unmount as unFC } from "./flashcards.js";
import { mount as mountQB, unmount as unQB } from "./qbank.js";
import { mount as mountFM, unmount as unFM } from "./focusMode.js";
import { recalculate, canRecalculate, countdownParts, liveReadiness } from "./readiness.js";
import { mount as mountLB } from "./leaderboard.js";
import { mountCopyLock } from "./copyLock.js";
import { toast } from "./toast.js";

const $ = (s) => document.querySelector(s);
let unsubs = [];
let selectedStream = "pcm";

const STREAM_SUBJECTS = {
  pcm: ["042", "043", "041"],
  pcb: ["042", "043"],
  pcmb: ["042", "043", "041"],
  comm: ["041"],
};

function paint(user) {
  if (!user) return;
  const pct = Math.round(overallPercent(user));
  $("#hudXp").textContent = (user.stats?.xp || 0) + " XP";
  $("#hudStreak").textContent = (user.stats?.streakDays || 0) + "🔥";
  $("#dialPct").textContent = pct + "%";
  const arc = $("#dialArc");
  if (arc) arc.setAttribute("stroke-dashoffset", String(326.7 * (1 - pct / 100)));

  const cd = canRecalculate(user), btn = $("#recalcBtn");
  if (btn) {
    btn.disabled = !cd.allowed;
    btn.textContent = cd.allowed
      ? "Recalculate readiness"
      : "Recalculate in " + countdownParts(cd.remainingMs).label;
  }

  const vis = $("#visLeaderboard");
  if (vis) vis.checked = !(user.visibility && user.visibility.leaderboard === false);

  const emailEl = $("#accountEmail");
  if (emailEl) {
    emailEl.textContent = user.profile?.email
      ? `${user.profile.displayName || "Student"} · ${user.profile.email}`
      : (user.profile?.displayName || "Student");
  }
}

(function bootstrap() {
  const a = configureAuth(appConfig.auth);
  const s = configureStore(appConfig.store);
  if (!a.clientIdConfigured) console.warn("[kognis] auth: clientId not configured");
  if (!s.configured) console.info("[kognis] store: local mirror mode active (no DB)");
})();

mountCopyLock();

function openStreamModal() {
  const modal = $("#streamSetupModal");
  if (!modal) return;
  modal.classList.remove("hidden");
  modal.querySelectorAll(".sc2").forEach((b) => {
    b.classList.toggle("on", b.dataset.stream === selectedStream);
    b.onclick = () => {
      selectedStream = b.dataset.stream;
      modal.querySelectorAll(".sc2").forEach((x) => x.classList.toggle("on", x === b));
    };
  });
}

async function startApp() {
  $("#authGate").classList.add("hidden");
  await initData();

  const u = getUser();
  if (u && (!u.profile?.onboardingComplete || !u.profile?.stream)) {
    openStreamModal();
  } else {
    $("#appShell").classList.remove("hidden");
  }

  unsubs.forEach((f) => f());
  unsubs = [subscribe(paint)];
  paint(getUser());
  setInterval(() => paint(getUser()), 1000);

  const views = { home: null, flash: mountFC, qbank: mountQB, focus: mountFM, leader: mountLB };
  document.querySelectorAll(".nb").forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll(".nb").forEach((x) => x.classList.toggle("on", x === b));
      unFC(); unQB(); unFM();
      document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
      const id = "v-" + b.dataset.v, el = document.getElementById(id);
      if (!el) return;
      el.classList.remove("hidden");
      el.classList.remove("enter");
      void el.offsetWidth;
      el.classList.add("enter");
      if (views[b.dataset.v]) views[b.dataset.v](el.querySelector("[data-mount]") || el);
      if (b.dataset.v === "home") mountHome();
    };
  });

  $("#accountBtn").onclick = () => $("#accountModal").classList.remove("hidden");
  $("#closeAccountBtn").onclick = () => $("#accountModal").classList.add("hidden");
  $("#accountModal").onclick = (e) => { if (e.target.id === "accountModal") $("#accountModal").classList.add("hidden"); };

  $("#visLeaderboard").onchange = async (e) => {
    await setLeaderboardVisibility(e.target.checked);
    toast(e.target.checked ? "Visible on leaderboard" : "Now shown as Anonymous");
  };

  $("#editStreamBtn").onclick = () => {
    $("#accountModal").classList.add("hidden");
    openStreamModal();
  };

  $("#saveStreamBtn").onclick = async () => {
    await update((doc) => {
      doc.profile.stream = selectedStream;
      doc.profile.subjects = STREAM_SUBJECTS[selectedStream] || ["042", "043", "041"];
      doc.profile.onboardingComplete = true;
    });
    $("#streamSetupModal").classList.add("hidden");
    $("#appShell").classList.remove("hidden");
    mountHome();
    toast("Workspace ready");
  };

  $("#clearLocalBtn").onclick = () => {
    const cur = getUser();
    if (cur) clearLocalMirror(cur.uid);
    toast("Local mirror cleared");
    setTimeout(() => location.reload(), 400);
  };

  $("#accountSignOutBtn").onclick = async () => {
    unsubs.forEach((f) => f());
    unsubs = [];
    await signOut(() => location.reload());
  };

  mountHome();
}

function mountHome() {
  const u = getUser();
  if (!u) return;
  const bd = liveReadiness(u).breakdown || {};
  $("#homeSubs").innerHTML =
    Object.keys(bd)
      .map(
        (s) =>
          `<div class="spr"><span class="nm">${bd[s].name}</span><span class="mb"><i style="width:${bd[s].pct}%"></i></span><span class="pv">${bd[s].pct}%</span></div>`
      )
      .join("") || '<p class="hint">Hit “Recalculate readiness” to compute your breakdown.</p>';
}

$("#recalcBtn") &&
  ($("#recalcBtn").onclick = async () => {
    const s = await recalculate();
    if (s != null) mountHome();
  });

initAuth(startApp, () => location.reload());

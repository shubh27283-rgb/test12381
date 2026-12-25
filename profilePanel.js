/* profilePanel.js — unified Profile + Settings panel, anchored to the top-left
   diamond trigger (replaces the separate settings gear). */
import { getUser, update, setLeaderboardVisibility } from './cloudStore.js';
import { toast } from './toast.js';
import { STREAM_CHOICES } from './streamSelect.js';
import { activeSubjectKeys, subjectMeta, activeSyllabus } from './progressEngine.js';

let openPanel = null;
export function mount(mountEl){
  const user = getUser();
  if(!user){ mountEl.innerHTML='<div class="empty">Sign in first.</div>'; return; }
  const allSubs = Object.keys(activeSyllabus(user) || {});
  const mine = new Set(user.profile.userSubjects || []);
  mountEl.innerHTML = `
    <div class="prow"><b>${user.profile.displayName}</b><span class="hint">${user.profile.email||'signed in'}</span></div>
    <div class="prow"><b>Stream</b>
      <select id="pfStream">${STREAM_CHOICES.map(c=>`<option value="${c.id}"${c.id===user.profile.stream?' selected':''}>${c.title} — ${c.sub}</option>`).join('')}</select></div>
    <div class="prow col"><b>My subjects <span class="hint">(drives the PYQ module)</span></b>
      <div class="subgrid">${allSubs.map(s=>`<label class="subchk"><input type="checkbox" data-s="${s}"${mine.has(s)?' checked':''}> ${(subjectMeta(user,s)||{}).name||s}</label>`).join('')}</div>
      <button class="btn gh sm" id="pfSubSave">Save subjects</button></div>
    <div class="setrow"><div><b>Show me on the leaderboard</b>
      <span>When off you appear as "Anonymous" — rank and metrics stay, name and avatar are hidden.</span></div>
      <label class="switch"><input type="checkbox" id="pfVis"${user.visibility.leaderboard!==false?' checked':''}><span class="slider"></span></label></div>
    <div class="setrow"><div><b>Theme</b><span>Applies instantly and is stored locally only.</span></div>
      <select id="pfTheme"><option value="light">Light</option><option value="dark">Dark</option></select></div>
    <div class="setrow"><div><b>Accent</b><span>Custom UI palette.</span></div>
      <select id="pfPal"><option value="indigo">Indigo</option><option value="amber">Amber</option><option value="mint">Mint</option><option value="rose">Rose</option></select></div>
    <p class="hint">Copy-lock is a light deterrent on study screens, not DRM.</p>`;
  const $ = s => mountEl.querySelector(s);
  $('#pfStream').onchange = async e => {
    const c = STREAM_CHOICES.find(x=>x.id===e.target.value);
    await update(u=>{ u.profile.stream=c.id; u.profile.userSubjects=c.subjects.slice(); });
    toast('Stream switched to ' + c.id); mount(mountEl);
  };
  $('#pfSubSave').onclick = async () => {
    const picked = [...mountEl.querySelectorAll('[data-s]')].filter(i=>i.checked).map(i=>i.dataset.s);
    if(!picked.length){ toast('Pick at least one subject'); return; }
    await update(u=>{ u.profile.userSubjects = picked; });
    toast('PYQ subjects updated (' + picked.length + ')');
  };
  $('#pfVis').onchange = async e => { await setLeaderboardVisibility(e.target.checked); toast(e.target.checked?'Visible on the leaderboard':'You now appear as Anonymous'); };
  const theme = (user.ui && user.ui.theme) || 'light', pal = (user.ui && user.ui.palette) || 'indigo';
  $('#pfTheme').value = theme; $('#pfPal').value = pal;
  $('#pfTheme').onchange = e => { document.body.dataset.theme = e.target.value; update(u=>{ u.ui=u.ui||{}; u.ui.theme=e.target.value; }); };
  $('#pfPal').onchange   = e => { document.body.dataset.p   = e.target.value; update(u=>{ u.ui=u.ui||{}; u.ui.palette=e.target.value; }); };
}
export function open(mountEl){ openPanel = mountEl; mount(mountEl); }
export function close(){ openPanel = null; }

/* pyq.js — standalone PYQ module, fully driven by user-selected subjects.
   Subjects come from profile.userSubjects (validated against the active
   syllabus source). Nothing about a single student's subjects is hardcoded. */
import { getUser, update, grantXp } from './cloudStore.js';
import { activeSyllabus, activeSubjectKeys, subjectMeta } from './progressEngine.js';
import { toast } from './toast.js';

let bank=[], filtered=[], idx=0, unmountFns=[];
export function setRemoteBank(rows){ if(Array.isArray(rows)) bank = rows; }

const subjectName = (user, code) => (subjectMeta(user, code) || {}).name || code;

export async function mount(mountEl){
  if(!bank.length){ try{ bank = await (await fetch('./questions.json')).json(); }catch(e){ bank=[]; } }
  const user = getUser();
  if(!user){ mountEl.innerHTML='<div class="empty">Sign in to practise PYQs.</div>'; return; }
  const subs = userSubjects(user);
  mountEl.innerHTML = `
    <div class="pyqbar">
      <label class="lbl">Subject
        <select id="pyqSub">${subs.map(s=>`<option value="${s}">${subjectName(user,s)}</option>`).join('')}</select></label>
      <label class="lbl">Year
        <select id="pyqYear"><option value="all">All years</option></select></label>
      <span class="pyqcount" id="pyqCount"></span>
    </div>
    <div id="pyqBody"></div>
    <p class="hint">Questions are pulled live from the bank by the subject you pick — add or remove subjects in Profile to change this list.</p>`;
  const $ = s => mountEl.querySelector(s);
  const refreshYears = () => {
    const sub = $('#pyqSub').value;
    const years = [...new Set(bank.filter(q=>q.subject===sub).map(q=>q.year))].sort((a,b)=>b-a);
    $('#pyqYear').innerHTML = '<option value="all">All years</option>' + years.map(y=>`<option value="${y}">${y}</option>`).join('');
  };
  const rebuild = () => {
    const sub = $('#pyqSub').value, yr = $('#pyqYear').value;
    filtered = bank.filter(q => q.subject===sub && (yr==='all' || String(q.year)===yr));
    idx = 0;
    $('#pyqCount').textContent = filtered.length ? `${filtered.length} question${filtered.length>1?'s':''}` : 'No questions for this filter';
    render();
  };
  const render = () => {
    const body = $('#pyqBody'); const q = filtered[idx];
    if(!q){ body.innerHTML='<div class="empty">No PYQs match this subject/year yet.</div>'; return; }
    body.innerHTML = `<div class="ffq" style="font-family:var(--fd);font-size:17px;margin-bottom:12px">${q.q}</div>
      <div>${q.options.map((o,i)=>`<button class="qopt" data-i="${i}">${i+1}. ${o}</button>`).join('')}</div>
      <p class="hint">${subjectName(user, q.subject)} · ${q.chapter} · ${q.year} · ${q.tag||'PYQ'}</p>
      <div class="pyqnav"><button class="btn gh sm" id="pyqPrev">◀ Prev</button><button class="btn gh sm" id="pyqNext">Next ▶</button></div>`;
    body.querySelectorAll('.qopt').forEach(b=>b.onclick=()=>answer(+b.dataset.i));
    body.querySelector('#pyqPrev').onclick = () => { if(filtered.length){ idx=(idx-1+filtered.length)%filtered.length; render(); } };
    body.querySelector('#pyqNext').onclick = () => { if(filtered.length){ idx=(idx+1)%filtered.length; render(); } };
  };
  const answer = async (i) => {
    const q = filtered[idx]; if(!q) return;
    $('#pyqBody').querySelectorAll('.qopt').forEach((b,j)=>{
      b.disabled = true;
      if(j===q.answerIndex) b.classList.add('ok'); else if(j===i) b.classList.add('bad');
    });
    const correct = i === q.answerIndex;
    let decision = null;
    await update(u=>{
      if(!u.qbank.attemptedIds.includes(q.id)) u.qbank.attemptedIds.push(q.id);
      if(correct && !u.qbank.correctIds.includes(q.id)) u.qbank.correctIds.push(q.id);
      const acc = u.qbank.pyqAccuracyBySubject; acc[q.subject]=acc[q.subject]||{a:0,c:0};
      acc[q.subject].a += 1; if(correct) acc[q.subject].c += 1;
    });
    if(correct) decision = await grantXp(10, 'pyq:'+q.id);
    if(decision && !decision.allowed) toast('Correct — but XP is paused (rate limit). Logged, not awarded.');
    else toast(correct ? 'Correct · +10 XP' : 'Not quite — review this one');
  };
  $('#pyqSub').onchange = () => { refreshYears(); rebuild(); };
  $('#pyqYear').onchange = rebuild;
  const key = e => { const n=parseInt(e.key,10); if(n>=1 && n<=4 && filtered[idx]) answer(n-1); };
  document.addEventListener('keydown', key);
  unmountFns.push(()=>document.removeEventListener('keydown', key));
  refreshYears(); rebuild();
}
/* The subject list is a user variable, never a constant. Falls back to the
   active stream's subjects when the profile list is empty. */
export function userSubjects(user){
  const u = user || getUser();
  const declared = (u && u.profile && Array.isArray(u.profile.userSubjects)) ? u.profile.userSubjects : [];
  const valid = declared.filter(s => subjectMeta(u, s));
  return valid.length ? valid : activeSubjectKeys(u);
}
export function unmount(){ unmountFns.forEach(f=>{try{f()}catch(e){}}); unmountFns=[]; }

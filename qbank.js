/* qbank: MCQ/PYQ practice. Compact question objects; only attempt IDs persisted. */
import { getUser, update } from './cloudStore.js';
import { toast } from './toast.js';
let qs=[], unmountFns=[];
export async function mount(mountEl){
  try{ qs=await (await fetch('./questions.json')).json(); }catch(e){ qs=[]; }
  if(!Array.isArray(qs)) qs=[];
  if(!qs.length){
    mountEl.innerHTML='<div class="empty">No questions available yet. Check back soon.</div>';
    return;
  }
  render(mountEl, qs[0]);
  const key=e=>{ const n=parseInt(e.key,10); if(n>=1&&n<=4) answer(mountEl,n-1); };
  document.addEventListener('keydown',key);
  unmountFns.push(()=>document.removeEventListener('keydown',key));
}
function render(mountEl,q){
  mountEl.innerHTML=`<div class="ffq" style="font-family:var(--fd);font-size:17px;margin-bottom:12px">${q.q}</div>
    <div>${q.options.map((o,i)=>`<button class="qopt" data-i="${i}">${i+1}. ${o}</button>`).join('')}</div>
    <p class="hint">${q.subject||'—'} · ${q.chapter||'—'} · ${q.year||'—'}${q.tag?' · '+q.tag:''}</p>`;
  mountEl.querySelectorAll('.qopt').forEach(b=>b.onclick=()=>answer(mountEl,+b.dataset.i));
}
async function answer(mountEl,i){
  const q=qs[0];
  if(!q) return;
  mountEl.querySelectorAll('.qopt').forEach((b,j)=>{
    b.disabled=true;
    if(j===q.answerIndex) b.classList.add('ok');
    else if(j===i) b.classList.add('bad');
  });
  const correct=i===q.answerIndex;
  await update(u=>{
    if(!u.qbank.attemptedIds.includes(q.id)) u.qbank.attemptedIds.push(q.id);
    if(correct){ if(!u.qbank.correctIds.includes(q.id)) u.qbank.correctIds.push(q.id); u.stats.xp+=10; }
    const acc=u.qbank.pyqAccuracyBySubject;
    acc[q.subject]=acc[q.subject]||{a:0,c:0};
    acc[q.subject].a+=1; if(correct) acc[q.subject].c+=1;
  });
  toast(correct?'Correct · +10 XP':'Not quite — review this one');
  setTimeout(()=>{ qs.push(qs.shift()); render(mountEl,qs[0]); },900);
}
export function unmount(){ unmountFns.forEach(f=>{try{f()}catch(e){}}); unmountFns=[]; }

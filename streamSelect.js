/* streamSelect.js — stream-selection screen.
   PCB = board + NEET corner · PCM = board + JEE corner
   JEE / NEET = dedicated modes (board Overview + board Syllabus hidden,
   syllabus source swapped, Overview re-mapped to exam-specific widgets). */
import { getUser, update } from './cloudStore.js';
import { activeSubjectKeys, subjectMeta } from './progressEngine.js';
import { toast } from './toast.js';

export const STREAM_CHOICES = [
  { id:'PCB',  title:'PCB',  sub:'Board + NEET Corner',  detail:'Standard board experience plus a dedicated NEET corner.', subjects:['042','043','041'] },
  { id:'PCM',  title:'PCM',  sub:'Board + JEE Corner',   detail:'Standard board experience plus a dedicated JEE corner.',  subjects:['042','043','041'] },
  { id:'JEE',  title:'JEE',  sub:'Dedicated JEE Mode',   detail:'Board blocks hidden. JEE syllabus + JEE summary metrics.', subjects:['JEE-PHY','JEE-CHE','JEE-MAT'] },
  { id:'NEET', title:'NEET', sub:'Dedicated NEET Mode',  detail:'Board blocks hidden. NEET syllabus + NEET summary metrics.', subjects:['NEET-BIO','NEET-PHY','NEET-CHE'] }
];
export function mount(mountEl, onDone){
  const user = getUser();
  const cur = (user && user.profile && user.profile.stream) || 'PCM';
  mountEl.innerHTML = `
    <div class="stream-grid">
      ${STREAM_CHOICES.map(c=>`<button class="stream-card${c.id===cur?' on':''}" data-s="${c.id}">
        <b>${c.title}</b><span class="ssub">${c.sub}</span><span class="sdet">${c.detail}</span>
        <span class="ssubj">${c.subjects.map(s=>(subjectMeta(user,s)||{}).name||s).join(' · ')}</span>
      </button>`).join('')}
    </div>
    <p class="hint" style="margin-top:12px">Flashcards, Formulas, Tasks, Focus timer and Reward points are preserved in every mode.</p>`;
  mountEl.querySelectorAll('.stream-card').forEach(b=>b.onclick=async()=>{
    const id = b.dataset.s;
    const choice = STREAM_CHOICES.find(c=>c.id===id);
    await update(u=>{
      u.profile.stream = id;
      u.profile.userSubjects = choice.subjects.slice();   // PYQ module follows this variable
      u.profile.updatedAt = Date.now();
    });
    toast('Stream set to ' + id + ' — ' + choice.sub);
    if(onDone) onDone(id);
  });
}

/* syllabus.js — stream-aware syllabus view with per-chapter custom revision
   stages. In dedicated JEE/NEET mode the board blocks are hidden upstream
   (app.js) and this renders the JEE/NEET syllabus instead. */
import { getUser, update, grantXp } from './cloudStore.js';
import { activeSubjectKeys, subjectMeta, chaptersOf, chapterProgress,
         toggleChapterStage, addStage, removeStage, unitPercentFromChapters, setUnitCompletion } from './progressEngine.js';
import { toast } from './toast.js';

let open = null, unmountFns=[];
export function mount(mountEl){
  const user = getUser();
  if(!user){ mountEl.innerHTML='<div class="empty">Sign in to track your syllabus.</div>'; return; }
  const subs = activeSubjectKeys(user);
  mountEl.innerHTML = `
    <div class="stagebar">
      <b class="stbl">Revision stages</b>
      <span id="stageChips">${user.revision.stages.map(s=>`<span class="chip stage-chip" data-s="${s.id}">${s.label} <em>${s.xp} XP</em> <button class="x" data-x="${s.id}" title="Remove">×</button></span>`).join('')}</span>
      <button class="btn gh sm" id="addStage">+ Add stage</button>
    </div>
    <div class="subpick">${subs.map((s,i)=>`<button class="sp-tab${i===0?' on':''}" data-s="${s}">${(subjectMeta(user,s)||{}).name||s}</button>`).join('')}</div>
    <div id="sylBody"></div>`;
  const $ = s => mountEl.querySelector(s);
  const renderSubject = subj => {
    const meta = subjectMeta(user, subj) || { units:[] };
    const body = $('#sylBody');
    body.innerHTML = meta.units.map(u=>{
      const up = unitPercentFromChapters(user, subj, u.id);
      const pct = up===null ? Math.round(((user.syllabus[subj]||{})[u.id]||{}).c*100||0) : Math.round(up*100);
      const chs = chaptersOf(user, subj).filter(c=>c.unitId===u.id);
      const isOpen = open === subj+'|'+u.id;
      return `<div class="unit-wrap">
        <div class="unit" data-u="${u.id}">
          <b style="min-width:220px;font-size:13px">${u.name}</b>
          <span class="mb"><i style="width:${pct}%"></i></span><span class="pv">${pct}%</span>
          <button class="btn gh sm" data-tog="${u.id}">${isOpen?'Hide chapters':'Chapters'}</button>
        </div>
        ${isOpen ? `<div class="chapbox">${chs.map(c=>{
          const cp = chapterProgress(user, subj, c.unitId, c.chapter);
          return `<div class="chaprow"><span class="chnm">${c.chapter}</span>
            <span class="stages">${user.revision.stages.map(st=>{
              const on = !!(user.revision.chapters[subj+'|'+c.unitId+'|'+encodeURIComponent(c.chapter)]||{})[st.id]?.done;
              return `<button class="stg${on?' on':''}" data-t="${st.id}" data-c="${encodeURIComponent(c.chapter)}" data-u="${c.unitId}" title="${st.label} (+${st.xp} XP)">${st.label}</button>`;
            }).join('')}</span>
            <span class="chpct">${cp.done}/${cp.total}</span></div>`;
        }).join('')}</div>` : ''}
      </div>`;
    }).join('');
    body.querySelectorAll('[data-tog]').forEach(b=>b.onclick=()=>{ const k=subj+'|'+b.dataset.tog; open = open===k?null:k; renderSubject(subj); });
    body.querySelectorAll('.stg').forEach(b=>b.onclick=async ()=>{
      const chapter = decodeURIComponent(b.dataset.c), unitId = b.dataset.u, stageId = b.dataset.t;
      let res=null;
      await update(u=>{ res = toggleChapterStage(u, subj, unitId, chapter, stageId); });
      if(res && res.done && res.xp>0){
        const d = await grantXp(res.xp, 'revision:'+stageId);
        if(!d.allowed) toast(`${res.stage.label} ticked — XP paused (rate limit), logged only`);
        else toast(`${res.stage.label} · +${res.xp} XP`);
      } else toast('Stage unticked');
      renderSubject(subj);
    });
  };
  mountEl.querySelectorAll('.sp-tab').forEach(b=>b.onclick=()=>{
    mountEl.querySelectorAll('.sp-tab').forEach(x=>x.classList.toggle('on',x===b)); open=null; renderSubject(b.dataset.s);
  });
  $('#addStage').onclick = async () => {
    const label = prompt('New revision stage name (e.g. "Formula sheet")'); if(!label) return;
    const xp = parseInt(prompt('XP awarded for this stage (0–50)','8'),10) || 0;
    await update(u=>{ addStage(u, label, xp); });
    mount(mountEl);
  };
  mountEl.querySelectorAll('[data-x]').forEach(b=>b.onclick=async e=>{
    e.stopPropagation();
    await update(u=>{ removeStage(u, b.dataset.x); });
    mount(mountEl);
  });
  renderSubject(subs[0]);
}
export function unmount(){ unmountFns.forEach(f=>{try{f()}catch(e){}}); unmountFns=[]; }

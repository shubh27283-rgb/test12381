/* flashcards: deck filtering, flip, keyboard shortcuts, unique-review tracking, XP. */
import { getUser, update } from './cloudStore.js';
import { toast } from './toast.js';

let cards=[], deck=[], idx=0, unmountFns=[];

export async function mount(mountEl){
  const [fc, fm] = await Promise.all([
    fetch('./formulas.json').then(r=>r.json()),
    Promise.resolve(null)
  ]);
  // Build cards from formula bank (Q = term, A = description) — replace/augment with real card data later.
  cards=[];
  Object.entries(fc).forEach(([subj,chs])=>Object.entries(chs).forEach(([ch,entries])=>{
    entries.forEach((e,i)=>{
      const q=e[0]||e.name||'', a=e[1]||e.formula||'';
      if(q&&a) cards.push({id:subj+'-'+ch+'-'+i, subject:subj, chapter:ch, q, a});
    });
  }));
  mountEl.innerHTML=`
    <div class="fcpick">
      <select id="fcSub">${['all',...new Set(cards.map(c=>c.subject))].map(s=>`<option value="${s}">${s==='all'?'All subjects':s}</option>`).join('')}</select>
      <select id="fcCh"></select>
      <button class="btn gh sm" id="fcShuf">↻ Shuffle</button></div>
    <div class="fcstage"><div class="fcard" id="fcCard">
      <div class="ff front"><div class="fflbl">Question</div><div class="ffq" id="fcQ">—</div><div class="ffhint">Space to flip</div></div>
      <div class="ff back"><div class="fflbl">Answer</div><div class="ffa" id="fcA"></div><div class="ffhint">Space to flip back</div></div></div></div>
    <div class="fcprog"><b id="fcPos">0</b> of <b id="fcTot">0</b></div>
    <div class="fcnav"><button class="fcarr" id="fcPrev">◀</button><button class="fcmark" id="fcKnown">✓ Known (+15 XP)</button>
      <button class="fcarr" id="fcNext">▶</button></div>
    <p class="hint">Keys: ← → move · Space flip · 1–4 rate (ease)</p>`;
  const $=s=>mountEl.querySelector(s);
  function rebuild(){
    const sub=$('#fcSub').value, ch=$('#fcCh').value;
    deck=cards.filter(c=>(sub==='all'||c.subject===sub)&&(ch==='all'||c.chapter===ch));
    idx=0; paint();
  }
  function paint(){
    const c=deck[idx];
    $('#fcCard').classList.remove('flip');
    $('#fcQ').textContent=c?c.q:'No cards in this deck.';
    $('#fcA').textContent=c?c.a:'';
    $('#fcPos').textContent=deck.length?idx+1:0;
    $('#fcTot').textContent=deck.length;
  }
  const flip=()=>{ if(deck.length) $('#fcCard').classList.toggle('flip'); };
  const move=d=>{ if(!deck.length)return; idx=(idx+d+deck.length)%deck.length; paint(); };
  const known=()=>{ const c=deck[idx]; if(!c)return;
    update(u=>{
      u.stats.flashcardsReviewedTotal+=1; u.stats.xp+=15;
      u.flashcards=u.flashcards||{reviewed:{}};
      const d=new Date().toISOString().slice(0,10);
      (u.flashcards.reviewed[d]=u.flashcards.reviewed[d]||{});
      u.flashcards.reviewed[d][c.id]=1;
    }).then(()=>{ toast('Known · +15 XP'); move(1); });
  };
  $('#fcSub').onchange=e=>{ const s=e.target.value;
    $('#fcCh').innerHTML=['all',...new Set(cards.filter(c=>s==='all'||c.subject===s).map(c=>c.chapter))]
      .map(c=>`<option value="${c}">${c==='all'?'All chapters':c}</option>`).join(''); rebuild(); };
  $('#fcCh').onchange=rebuild;
  $('#fcShuf').onclick=()=>{ deck.sort(()=>Math.random()-0.5); idx=0; paint(); };
  $('#fcPrev').onclick=()=>move(-1); $('#fcNext').onclick=()=>move(1);
  $('#fcKnown').onclick=known;
  $('#fcCard').onclick=flip;
  const key=e=>{
    if(e.key===' ') { e.preventDefault(); flip(); }
    else if(e.key==='ArrowRight') move(1);
    else if(e.key==='ArrowLeft') move(-1);
    else if(['1','2','3','4'].includes(e.key)) known();
  };
  document.addEventListener('keydown',key);
  unmountFns.push(()=>document.removeEventListener('keydown',key));
  $('#fcSub').dispatchEvent(new Event('change'));
}
export function unmount(){ unmountFns.forEach(f=>{try{f()}catch(e){}}); unmountFns=[]; }

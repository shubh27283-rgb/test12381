import { update } from './cloudStore.js';
import { toast } from './toast.js';

const DECK = [
  { q: 'State Gauss’s Law in electrostatics.', a: 'Total electric flux through a closed surface equals q_enclosed / ε₀.' },
  { q: 'Write the first-order integrated rate law.', a: 'k = (2.303 / t) · log(a / (a − x)), with half-life t½ = 0.693 / k.' },
  { q: 'What is the derivative of sin(x)?', a: 'cos(x).' }
];
let idx = 0, flipped = false;

export function mount(el){
  idx = 0; flipped = false;
  render(el);
}
function render(el){
  const card = DECK[idx];
  el.innerHTML = `
    <div class="fcard" id="fcBox">
      <div class="hint" style="margin-bottom:8px">${flipped ? 'ANSWER' : 'QUESTION'} · ${idx + 1} / ${DECK.length}</div>
      <div style="font-size:18px;font-weight:700">${flipped ? card.a : card.q}</div>
      <div class="hint" style="margin-top:14px">Tap card to flip (+5 XP)</div>
    </div>
    <div style="display:flex;gap:8px;justify-content:center;margin-top:14px">
      <button class="btn gh sm" id="fcPrev">◀ Prev</button>
      <button class="btn sm" id="fcFlip">Flip</button>
      <button class="btn gh sm" id="fcNext">Next ▶</button>
    </div>`;
  el.querySelector('#fcBox').onclick = flip;
  el.querySelector('#fcFlip').onclick = flip;
  el.querySelector('#fcPrev').onclick = () => { idx = (idx - 1 + DECK.length) % DECK.length; flipped = false; render(el); };
  el.querySelector('#fcNext').onclick = () => { idx = (idx + 1) % DECK.length; flipped = false; render(el); };
  async function flip(){
    flipped = !flipped;
    if(flipped){
      await update(u => { u.stats.xp += 5; u.stats.flashcardsReviewedTotal += 1; });
      toast('+5 XP');
    }
    render(el);
  }
}
export function unmount(){}

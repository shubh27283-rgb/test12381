/* corners.js — JEE Zone (PCM) and NEET Zone (PCB) as SEPARATE features from the
   PYQ module. Corners are exam-strategy surfaces; PYQs are the question bank. */
import { getUser } from './cloudStore.js';
import { activeSyllabus, subjectMeta } from './progressEngine.js';

export const CORNERS = {
  JEE: { title:'JEE Corner', blurb:'Board + JEE Main/Advanced strategy, high-weight topics and mock cadence.',
    plan:[['Daily','2 subject problem sets + 1 PYQ year slice'],
          ['Weekly','One full 3-hour JEE Main mock, then error-log review'],
          ['Monthly','Advanced-level revision pass on weak units'],
          ['Focus','Pomodoro 50/10 for numericals; Sprint 25/5 for theory']] },
  NEET:{ title:'NEET Corner', blurb:'Board + NEET strategy with Biology-weighted revision and NCERT anchoring.',
    plan:[['Daily','Biology NCERT line-by-line + 30 MCQs'],
          ['Weekly','One 200-question NEET mock with negative-marking discipline'],
          ['Monthly','Diagram + terminology revision sweep'],
          ['Focus','Sprint 25/5 for Biology recall, Pomodoro 50/10 for Physics']] }
};
export function mount(mountEl, cornerId){
  const user = getUser(); const c = CORNERS[cornerId] || CORNERS.JEE;
  const subs = Object.keys(activeSyllabus(user) || {});
  mountEl.innerHTML = `
    <h3 class="corner-h">${c.title}</h3>
    <p class="hint" style="margin-bottom:12px">${c.blurb}</p>
    <div class="corner-grid">${c.plan.map(([k,v])=>`<div class="corner-cell"><b>${k}</b><span>${v}</span></div>`).join('')}</div>
    <div class="corner-subs">${subs.map(s=>`<span class="chip">${(subjectMeta(user,s)||{}).name||s}</span>`).join('')}</div>
    <p class="hint" style="margin-top:12px">This corner is separate from the PYQ module — use the PYQ tab for question practice.</p>`;
}

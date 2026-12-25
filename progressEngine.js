/* progressEngine: weighted subject + overall aggregation, always recomputed (no cached totals). */
import { clampC } from './schema.js';

let SYL=null, SW={"042":1,"043":1,"041":1};
export async function initData(){
  SYL = await (await fetch('./syllabus.json')).json();
  try{ SW = (await (await fetch('./subjectWeights.json')).json()).subjectWeights || SW; }catch(e){}
}
export function syllabusData(){ return SYL; }

/* subjectPercent = Σ(w·c) / Σw · 100, clamped, division-by-zero guarded */
export function subjectPercent(user, subj){
  const units=(SYL&&SYL[subj]&&SYL[subj].units)||[];
  const prog=(user.syllabus&&user.syllabus[subj])||{};
  let num=0, den=0;
  units.forEach(u=>{ const w=Math.max(0,Number(u.w)||1); den+=w; num+=w*clampC((prog[u.id]||{}).c); });
  if(den<=0) return 0;
  return (num/den)*100;
}
/* overall = Σ(subjectWeight·subjectPercent) / ΣsubjectWeight */
export function overallPercent(user){
  let num=0, den=0;
  Object.keys(SYL||{}).forEach(s=>{
    const w=Math.max(0,Number(SW[s])||1); den+=w; num+=w*subjectPercent(user,s);
  });
  if(den<=0) return 0;
  return num/den;
}
export function breakdown(user){
  const out={};
  Object.keys(SYL||{}).forEach(s=>out[s]={name:SYL[s].name, pct:Math.round(subjectPercent(user,s)*10)/10});
  return out;
}
/* Atomic state transition: set unit completion, then callers re-render from fresh compute. */
export function setUnitCompletion(user, subj, unitId, c){
  user.syllabus[subj]=user.syllabus[subj]||{};
  user.syllabus[subj][unitId]={ c: clampC(c), updatedAt: Date.now() };
}
export function resetSubject(user, subj){
  user.syllabus[subj]={};
}

/* progressEngine — stream-aware weighted aggregation. Always recomputed from the
   live syllabus source (board | JEE | NEET), never from cached totals. */
import { clampC } from './schema.js';

let SYL=null, SW={"042":1,"043":1,"041":1}, STREAMS=null;
export async function initData(){
  SYL    = await (await fetch('./syllabus.json')).json();
  try{ STREAMS = await (await fetch('./streams.json')).json(); }catch(e){ STREAMS=null; }
  try{ SW = (await (await fetch('./subjectWeights.json')).json()).subjectWeights || SW; }catch(e){}
}
export function syllabusData(){ return SYL; }
export function streamsData(){ return STREAMS; }
export function streamDef(stream){
  return (STREAMS && STREAMS.streams && STREAMS.streams[stream]) || { label:stream, board:['042','043','041'], corner:'JEE' };
}
/* The active syllabus source for a user's stream. Dedicated JEE/NEET modes swap
   the source entirely and hide the board blocks (see app.js). */
export function activeSyllabus(user){
  const def = streamDef(user && user.profile && user.profile.stream);
  if(def.syllabus === 'JEE')  return (STREAMS && STREAMS.jeeSyllabus)  || {};
  if(def.syllabus === 'NEET') return (STREAMS && STREAMS.neetSyllabus) || {};
  return (STREAMS && STREAMS.boardSyllabus) || SYL || {};
}
export function activeSubjectKeys(user){
  const def = streamDef(user && user.profile && user.profile.stream);
  if(def.board && def.board.length) return def.board;
  return Object.keys(activeSyllabus(user));
}
export function isDedicatedMode(user){ return !!(streamDef(user && user.profile && user.profile.stream).hideBoard); }
export function subjectMeta(user, subj){
  const src = activeSyllabus(user);
  return (src && src[subj]) || null;
}
export function subjectPercent(user, subj){
  const meta = subjectMeta(user, subj);
  const units = (meta && meta.units) || [];
  const prog = (user.syllabus && user.syllabus[subj]) || {};
  let num=0, den=0;
  units.forEach(u=>{ const w=Math.max(0,Number(u.w)||1); den+=w; num+=w*clampC((prog[u.id]||{}).c); });
  if(den<=0) return 0;
  return (num/den)*100;
}
export function overallPercent(user){
  let num=0, den=0;
  activeSubjectKeys(user).forEach(s=>{
    const w=Math.max(0,Number(SW[s])||1); den+=w; num+=w*subjectPercent(user,s);
  });
  if(den<=0) return 0;
  return num/den;
}
export function breakdown(user){
  const o={};
  activeSubjectKeys(user).forEach(s=>{
    const m=subjectMeta(user,s)||{name:s};
    o[s]={name:m.name, pct:Math.round(subjectPercent(user,s)*10)/10};
  });
  return o;
}
export function setUnitCompletion(user, subj, unitId, c){
  user.syllabus[subj]=user.syllabus[subj]||{};
  user.syllabus[subj][unitId]={ c: clampC(c), updatedAt: Date.now() };
}
export function resetSubject(user, subj){ user.syllabus[subj]={}; }

/* ---- chapter + revision-stage helpers (per-chapter custom revision) ---- */
export const chapterKey = (subj, unitId, chapter) => `${subj}|${unitId}|${encodeURIComponent(chapter)}`;
export function chaptersOf(user, subj){
  const meta = subjectMeta(user, subj); const out=[];
  ((meta && meta.units) || []).forEach(u => (u.chapters||[u.name]).forEach(ch => out.push({ unitId:u.id, chapter:ch })));
  return out;
}
export function chapterStageState(user, subj, unitId, chapter){
  const key = chapterKey(subj, unitId, chapter);
  return (user.revision && user.revision.chapters && user.revision.chapters[key]) || {};
}
/* A chapter is "done" only when every configured stage is ticked — this is the
   granular replacement for the old binary done/undone flag. */
export function chapterProgress(user, subj, unitId, chapter){
  const stages = (user.revision && user.revision.stages) || [];
  const st = chapterStageState(user, subj, unitId, chapter);
  const done = stages.filter(s => st[s.id] && st[s.id].done).length;
  return { done, total: stages.length, c: stages.length ? done/stages.length : 0 };
}
export function unitPercentFromChapters(user, subj, unitId){
  const meta = subjectMeta(user, subj);
  const unit = ((meta && meta.units) || []).find(u=>u.id===unitId);
  if(!unit) return null;
  const chs = unit.chapters || [unit.name];
  if(!chs.length) return null;
  const sum = chs.reduce((n,ch)=>n + chapterProgress(user, subj, unitId, ch).c, 0);
  return sum / chs.length;
}
/* Toggling a stage keeps the unit's `c` in sync so readiness/flashcard flows
   keep working unchanged. */
export function toggleChapterStage(user, subj, unitId, chapter, stageId, now = Date.now()){
  user.revision = user.revision || { stages:[], chapters:{} };
  user.revision.chapters = user.revision.chapters || {};
  const key = chapterKey(subj, unitId, chapter);
  const row = user.revision.chapters[key] = user.revision.chapters[key] || {};
  const cur = row[stageId] && row[stageId].done;
  row[stageId] = { done: !cur, at: now };
  const c = unitPercentFromChapters(user, subj, unitId);
  if(c !== null) setUnitCompletion(user, subj, unitId, c);
  const stage = (user.revision.stages||[]).find(s=>s.id===stageId);
  return { done: !cur, xp: !cur ? (stage ? stage.xp : 0) : 0, stage };
}
export function addStage(user, label, xp){
  user.revision = user.revision || { stages:[], chapters:{} };
  const id = 's' + Date.now().toString(36);
  user.revision.stages.push({ id, label: String(label||'Stage').slice(0,40), xp: Math.max(0, Math.min(50, Number(xp)||0)) });
  return id;
}
export function removeStage(user, stageId){
  if(!user.revision) return;
  user.revision.stages = (user.revision.stages||[]).filter(s=>s.id!==stageId);
  Object.values(user.revision.chapters||{}).forEach(row=>{ delete row[stageId]; });
}

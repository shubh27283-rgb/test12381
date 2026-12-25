/* copyLock: best-effort copy deterrent on non-input study surfaces.
   NOT DRM. Blocks copy/cut/contextmenu only when the event target is not an
   editable field, so typing, pasting into inputs and text editing still work.
   Surfaces opt in by adding class "study-lock" (see base.css). */
const EDITABLE = 'input, textarea, [contenteditable], [contenteditable="true"]';
function isEditable(t){
  if(!t || !t.closest) return false;
  return !!t.closest(EDITABLE);
}
function inLockedSurface(t){
  return !!(t && t.closest && t.closest('.study-lock'));
}
function guard(e){
  if(isEditable(e.target)) return;                 // never block typing/editing
  if(!inLockedSurface(e.target)) return;           // only inside study surfaces
  e.preventDefault();
  try{ e.stopPropagation(); }catch(_){}
}
export function mountCopyLock(){
  document.addEventListener('copy', guard, true);
  document.addEventListener('cut', guard, true);
  document.addEventListener('contextmenu', guard, true);
  return function unmountCopyLock(){
    document.removeEventListener('copy', guard, true);
    document.removeEventListener('cut', guard, true);
    document.removeEventListener('contextmenu', guard, true);
  };
}

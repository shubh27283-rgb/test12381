const EDITABLE = 'input, textarea, [contenteditable], [contenteditable="true"]';
function isEditable(t){ return !!(t && t.closest && t.closest(EDITABLE)); }
function inLockedSurface(t){ return !!(t && t.closest && t.closest('.study-lock')); }
function guard(e){
  if(isEditable(e.target) || !inLockedSurface(e.target)) return;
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

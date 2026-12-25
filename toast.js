/* Non-blocking toast notifications */
let t;
export function toast(msg, ms=2200){
  const el=document.getElementById('toast');
  if(!el) return;
  el.textContent=msg; el.classList.add('on');
  clearTimeout(t); t=setTimeout(()=>el.classList.remove('on'), ms);
}

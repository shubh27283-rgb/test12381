/* View transition helpers (GPU-composited, respects prefers-reduced-motion via base.css) */
export function showView(id){
  document.querySelectorAll('.view').forEach(v=>{
    v.classList.toggle('hidden', v.id!==id);
    if(v.id===id){ v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter'); }
  });
}

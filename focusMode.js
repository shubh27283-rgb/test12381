import { update } from './cloudStore.js';
import { toast } from './toast.js';

let timer = null, left = 25 * 60;

export function mount(el){
  render(el);
}
function fmt(s){
  const m = String(Math.floor(s / 60)).padStart(2, '0');
  const sec = String(s % 60).padStart(2, '0');
  return `${m}:${sec}`;
}
function render(el){
  el.innerHTML = `
    <div class="tring">
      <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="none" stroke="var(--soft)" stroke-width="10"/>
      <circle cx="60" cy="60" r="52" fill="none" stroke="var(--a)" stroke-width="10" stroke-linecap="round"
        stroke-dasharray="326.7" stroke-dashoffset="${326.7 * (1 - left / (25 * 60))}"/></svg>
      <div class="tdisp"><b>${fmt(left)}</b><span class="hint">Deep work</span></div>
    </div>
    <div style="display:flex;gap:8px;justify-content:center;margin-top:14px">
      <button class="btn sm" id="fmStart">▶ Start</button>
      <button class="btn gh sm" id="fmPause">⏸ Pause</button>
      <button class="btn gh sm" id="fmReset">↻ Reset</button>
    </div>`;
  el.querySelector('#fmStart').onclick = () => {
    if(timer) return;
    timer = setInterval(async () => {
      left -= 1;
      if(left <= 0){
        clearInterval(timer); timer = null; left = 25 * 60;
        await update(u => { u.stats.xp += 40; u.stats.focusMinutesTotal += 25; });
        toast('Focus block done · +40 XP');
      }
      render(el);
    }, 1000);
  };
  el.querySelector('#fmPause').onclick = () => { clearInterval(timer); timer = null; };
  el.querySelector('#fmReset').onclick = () => { clearInterval(timer); timer = null; left = 25 * 60; render(el); };
}
export function unmount(){ clearInterval(timer); timer = null; }

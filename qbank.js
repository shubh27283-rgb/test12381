/* qbank — thin MCQ practice surface. Question data now comes from the PYQ bank;
   this view keeps the quick-drill flow and delegates filtering to pyq.js. */
import { mount as mountPYQ, unmount as unmountPYQ } from './pyq.js';
export function mount(mountEl){ mountPYQ(mountEl); }
export function unmount(){ unmountPYQ(); }

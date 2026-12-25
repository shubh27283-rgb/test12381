/* Google Identity Services sign-in lifecycle. No guest mode. */
import { loadUser, update, setStatus } from './cloudStore.js';

/* Config is injected, never hard-coded: call configureAuth({ clientId }) from the
   host page bootstrap. No placeholder credentials ship in this file. */
let CLIENT_ID = '';
export function configureAuth(cfg){
  cfg = cfg || {};
  CLIENT_ID = typeof cfg.clientId === 'string' ? cfg.clientId.trim() : '';
  return { clientIdConfigured: !!CLIENT_ID };
}
let idToken=null, profile=null;

export function initAuth(onAuthed, onSignedOut){
  const btnHost=document.getElementById('gsiBtn');
  if(!CLIENT_ID || !window.google?.accounts?.id){
    setStatus('Auth not configured — set clientId via configureAuth()', true);
    btnHost.innerHTML='<p class="hint">Sign-in unavailable: Google Identity Services is not configured.</p>';
    return;
  }
  window.google.accounts.id.initialize({
    client_id: CLIENT_ID,
    callback: async (resp)=>{
      idToken = resp.credential;
      try{
        const payload = JSON.parse(atob(idToken.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
        profile = { displayName: payload.name || payload.email, email: payload.email, sub: payload.sub };
        await loadUser(payload.sub);
        onAuthed(profile);
      }catch(e){ setStatus('Sign-in failed', true); }
    }
  });
  window.google.accounts.id.renderButton(btnHost,{theme:'outline',size:'large',text:'signin_with'});
}

export async function signOut(){
  try{ if(window.google?.accounts?.id) window.google.accounts.id.disableAutoSelect(); }catch(e){}
  idToken=null; profile=null;
  await update(()=>{}); // flush last state
  onSignedOutRedirect();
}
function onSignedOutRedirect(){ location.reload(); }
export function getProfile(){ return profile; }

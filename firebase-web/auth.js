import {mount} from './dashboard.js';
import {mountEmitir} from './emitir.js';
const byId=id=>document.getElementById(id);
const login=byId('google'),notice=byId('notice'),retry=byId('retry');
const endpoint='https://ofhiogczijhzkuqdjwvz.supabase.co/functions/v1/monotributo-panel';
retry.onclick=()=>location.reload();
function problem(msg){
  notice.textContent=msg;
  retry.hidden=false;
}
async function main(){
  const [{initializeApp},sdk,config]=await Promise.all([
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js'),
    fetch('/__/firebase/init.json',{cache:'no-store'}).then(r=>r.json())
  ]);
  const auth=sdk.getAuth(initializeApp(config));
  auth.languageCode='es';
  await sdk.setPersistence(auth,sdk.browserSessionPersistence);
  const provider=new sdk.GoogleAuthProvider();
  provider.setCustomParameters({prompt:'select_account'});
  let denied=false;
  login.onclick=async()=>{
    denied=false; login.disabled=true;retry.hidden=true;
    notice.textContent='Elegí tu cuenta de Google.';
    try{await sdk.signInWithPopup(auth,provider)}
    catch(e){
      login.disabled=false;
      const errors={'auth/popup-blocked':'Permití la ventana emergente o abrí este enlace en Chrome o Safari.',
        'auth/popup-closed-by-user':'Podés volver a iniciar sesión.',
        'auth/unauthorized-domain':'El dominio requiere autorización en Firebase.',
        'auth/operation-not-allowed':'Falta habilitar Google en Firebase Authentication.'};
      notice.textContent=errors[e.code]||'No se pudo iniciar sesión. Probá desde Chrome o Safari.';
    }
  };
  sdk.onAuthStateChanged(auth,async user=>{
    if(!user){
      byId('dashboard').replaceChildren();
      byId('dashboard').hidden=true;byId('gate').hidden=false;
      login.disabled=false;
      notice.textContent=denied?'Esa cuenta no está habilitada para consultar los comprobantes.':'';
      return;
    }
    notice.textContent='Consultando los comprobantes…';
    login.disabled=true;
    try{
      const res=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken()},
        referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(26000)});
      if(res.status===403||res.status===401){
        denied=res.status===403;
        await sdk.signOut(auth);
        if(!denied)problem('La sesión no se pudo validar. Volvé a ingresar.');
        return;
      }
      if(!res.ok)throw Error('lectura');
      const data=await res.json();
      if(auth.currentUser?.uid!==user.uid)return;
      mount(data);
      mountEmitir({getToken:()=>user.getIdToken(),names:data.people.map(p=>p[0])});
      byId('exit').onclick=async()=>{
        byId('dashboard').hidden=true;byId('dashboard').replaceChildren();
        await sdk.signOut(auth);location.replace('/');
      };
      byId('gate').hidden=true;byId('dashboard').hidden=false;
    }catch{problem('No pudimos consultar el historial. Volvé a intentar.')}
  });
}
main().catch(()=>problem('No pudimos conectar con Firebase. Revisá tu conexión y volvé a intentar.'));

// Validación común del origen y de la sesión de Google para las funciones del sitio.
export const response = (origin, status, data) => new Response(data ? JSON.stringify(data) : null, {
  status, headers: {
    ...(origin ? {'Access-Control-Allow-Origin': origin} : {}),
    'Access-Control-Allow-Methods':'POST, OPTIONS',
    'Access-Control-Allow-Headers':'authorization, content-type',
    'Cache-Control':'private, no-store',
    'Content-Type':'application/json; charset=utf-8',
    'Vary':'Origin',
    'X-Content-Type-Options':'nosniff'
  }
});
// Devuelve {origin} si la sesión es válida o {reply} con la respuesta de rechazo.
export async function session(req, env, verify) {
  const origin = req.headers.get('Origin');
  if(!env.site || !env.project || !env.allowed)
    return {reply:response(null,503,{error:'unavailable'})};
  if(!['web.app','firebaseapp.com'].some(domain=>origin==='https://'+env.site+'.'+domain))
    return {reply:response(null,403,{error:'origin'})};
  if(req.method==='OPTIONS') return {reply:response(origin,204)};
  if(req.method!=='POST') return {reply:response(origin,405,{error:'method'})};
  const token=/^Bearer ([a-zA-Z0-9_.-]{20,8192})$/.exec(req.headers.get('Authorization')||'')?.[1];
  if(!token) return {reply:response(origin,401,{error:'session'})};
  let payload;
  try{
    payload=await verify(token, env.project);
    if (!payload.sub || typeof payload.sub!=='string' || payload.sub.length>128 ||
        !Number.isInteger(payload.exp) || !Number.isInteger(payload.iat) ||
        !Number.isInteger(payload.auth_time) || payload.auth_time>Math.floor(Date.now()/1000)+10 ||
        payload.iat>Math.floor(Date.now()/1000)+10 || payload.exp<=Date.now()/1000 ||
        payload.iss!=='https://securetoken.google.com/'+env.project || payload.aud!==env.project)
      throw Error('session');
  }catch{return {reply:response(origin,401,{error:'session'})}}
  if(payload.email_verified!==true || payload.firebase?.sign_in_provider!=='google.com' ||
     !payload.email || payload.email.toLowerCase()!==env.allowed.toLowerCase())
    return {reply:response(origin,403,{error:'access'})};
  return {origin};
}

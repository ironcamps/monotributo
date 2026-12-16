// Entrada única para Firebase Hosting. Validar en el servidor, antes de leer Supabase.
const response = (origin, status, data) => new Response(data ? JSON.stringify(data) : null, {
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
export async function route(req, env, verify, read) {
  const origin = req.headers.get('Origin');
  if(!env.site || !env.project || !env.allowed || !env.key)
    return response(null,503,{error:'unavailable'});
  if(!['web.app','firebaseapp.com'].some(domain=>origin==='https://'+env.site+'.'+domain))
    return response(null,403,{error:'origin'});
  if(req.method==='OPTIONS') return response(origin,204);
  if(req.method!=='POST') return response(origin,405,{error:'method'});
  const token=/^Bearer ([a-zA-Z0-9_.-]{20,8192})$/.exec(req.headers.get('Authorization')||'')?.[1];
  if(!token) return response(origin,401,{error:'session'});
  let payload;
  try{
    payload=await verify(token, env.project);
    if (!payload.sub || typeof payload.sub!=='string' || payload.sub.length>128 ||
        !Number.isInteger(payload.exp) || !Number.isInteger(payload.iat) ||
        !Number.isInteger(payload.auth_time) || payload.auth_time>Math.floor(Date.now()/1000)+10 ||
        payload.iat>Math.floor(Date.now()/1000)+10 || payload.exp<=Date.now()/1000 ||
        payload.iss!=='https://securetoken.google.com/'+env.project || payload.aud!==env.project)
      throw Error('session');
  }catch{return response(origin,401,{error:'session'})}
  if(payload.email_verified!==true || payload.firebase?.sign_in_provider!=='google.com' ||
     !payload.email || payload.email.toLowerCase()!==env.allowed.toLowerCase())
    return response(origin,403,{error:'access'});
  try{
    const data=await read(env.key);
    if(!Array.isArray(data?.bills) || !data?.rates)throw Error('empty');
    return response(origin,200,data);
  }catch{return response(origin,503,{error:'upstream'})}
}

// Entrada única para Firebase Hosting. Validar en el servidor, antes de leer Supabase.
import {response, session} from '../_shared/session.mjs';
export async function route(req, env, verify, read) {
  if(!env.key) return response(null,503,{error:'unavailable'});
  const {origin, reply} = await session(req, env, verify);
  if(reply) return reply;
  try{
    const data=await read(env.key);
    if(!Array.isArray(data?.bills) || !data?.rates)throw Error('empty');
    return response(origin,200,data);
  }catch{return response(origin,503,{error:'upstream'})}
}

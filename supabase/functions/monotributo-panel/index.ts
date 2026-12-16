import {createRemoteJWKSet,jwtVerify} from 'npm:jose@5.10.0';
import {route} from './api.mjs';

const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const config={
  project: Deno.env.get('MONO_FIREBASE_PROJECT'),
  site: Deno.env.get('MONO_FIREBASE_SITE'),
  allowed: Deno.env.get('MONO_GOOGLE_EMAIL'),
  key: Deno.env.get('MONO_FIREBASE_READER')
};
async function verify(token:string, project:string){
  const result=await jwtVerify(token,keys,{
    algorithms:['RS256'],issuer:'https://securetoken.google.com/'+project,
    audience:project,requiredClaims:['sub','auth_time','iat','exp']
  });
  return result.payload;
}
async function read(clave:string){
  const url=Deno.env.get('SUPABASE_URL')!;
  const result=await fetch(url+'/rest/v1/rpc/monotributo_panel_google_v1',{
    method:'POST', headers:{apikey:Deno.env.get('SUPABASE_ANON_KEY')!,'Content-Type':'application/json'},
    body:JSON.stringify({clave}),signal:AbortSignal.timeout(15000),redirect:'error'
  });
  if(!result.ok)throw Error('lectura');
  return await result.json();
}
Deno.serve((req:Request)=>route(req,config,verify,read));

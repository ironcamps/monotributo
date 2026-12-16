import test from 'node:test';
import assert from 'node:assert/strict';
import {route} from '../supabase/functions/monotributo-panel/api.mjs';
const env={site:'ejemplo',project:'proyecto',allowed:'persona@example.org',key:'test'};
const now=Math.floor(Date.now()/1000);
const ok={sub:'persona',iat:now,auth_time:now,exp:now+600,email:env.allowed,email_verified:true,
  firebase:{sign_in_provider:'google.com'},aud:env.project,iss:'https://securetoken.google.com/'+env.project};
const req=(method='POST',origin='https://ejemplo.web.app',authorization='Bearer '+'x'.repeat(25))=>
  new Request('https://example.org/api',{method,headers:{origin,authorization}});
const deny=async (request, code, changes={}, verify=async()=>({...ok,...changes}))=>{
 let read=false;
 const r=await route(request,env,verify,async()=>{read=true});
 assert.equal(r.status,code);assert.equal(read,false);
};
test('Dominio y método',async()=>{
 await deny(req('OPTIONS'),204);await deny(req('GET'),405);
 await deny(req('POST','https://ejemplo.web.app.otro.com'),403);
});
test('Falta sesión, firma inválida, token vencido y proyecto ajeno',async()=>{
 await deny(req('POST',undefined,''),401);await deny(req(),401,{},async()=>{throw Error()});
 for(const c of [{exp:0},{aud:'ajeno'},{iss:'https://fake.test'},{auth_time:now+600},{sub:''}])
   await deny(req(),401,c);
});
test('Otra cuenta, proveedor diferente y correo sin verificar',async()=>{
 for(const c of [{email:'otro@example.org'},{firebase:{sign_in_provider:'password'}},{email_verified:false}])
   await deny(req(),403,c);
});
test('Lectura solo para la cuenta habilitada',async()=>{
 const r=await route(req(),env,async()=>ok,async k=>k===env.key?{bills:[],rates:{H:1}}:null);
 assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
 assert.deepEqual(await r.json(),{bills:[],rates:{H:1}});
});

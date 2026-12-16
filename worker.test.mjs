import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from './dist/server/index.js';
import {Script} from 'node:vm';
export const demo={date:'2026-12-15',loaded:'2026-12-15',since:'2026-08-01',raw:1,people:[['Diego','H'],['Lucía','H']],rates:{H:950000},bills:[[0,11,'00001-00000001','2026-08-01',766050,'ok']],issues:[]};
const env={MONOTRIBUTO_READ_KEY:'demo-read-only',SUPABASE_PUBLISHABLE_KEY:'publishable-demo'};
const run=(path='/',method='GET',login=true)=>worker.fetch(new Request('https://unit.invalid'+path,{method,headers:login?{'oai-authenticated-user-id':'owner'}:{}}),env);
test('Rechaza accesos sin sesión y escrituras antes de consultar',async()=>{
  for(const path of ['/','/api/panel']){
    assert.equal((await run(path,'GET',false)).status,401);
    assert.equal((await run(path,'POST')).status,405);
  }
  assert.equal((await run('/.env')).status,404);
});
test('El documento es privado, válido y no contiene secretos',async(t)=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json(demo));
  const res=await run();
  assert.equal(res.status,200);
  assert.match(res.headers.get('cache-control'),/no-store/);
  const body=await res.text();
  assert.ok(!body.includes(env.MONOTRIBUTO_READ_KEY)&&!body.includes(env.SUPABASE_PUBLISHABLE_KEY));
  new Script(body.split('<script>')[1].split('</script>')[0]);
  assert.deepEqual(await (await run('/api/panel')).json(),demo);
});
test('Rechaza campos inesperados en el HTML',async(t)=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({...demo,issues:[[0,11,'00001-00000001','2026-09-01',null,'importe',[[demo.date,1,'<script>',1]]]]}));
 assert.equal((await run()).status,503);
});
test('Un error remoto no expone detalles',async(t)=>{
 t.mock.method(globalThis,'fetch',async()=>new Response('Información privada',{status:500}));
 const res=await run();
 assert.equal(res.status,503);
 assert.ok(!(await res.text()).includes('Información privada'));
});

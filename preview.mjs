// Servidor local de desarrollo con datos sintéticos y sin acceso a la nube.
import http from 'node:http';
import worker from './dist/server/index.js';
const mock={date:'2026-12-15',loaded:'2026-12-15',since:'2026-08-01',raw:2,people:[['Diego','H'],['Lucía','H']],rates:{H:8000000000},bills:[[0,11,'00001-00000001','2026-08-01',80000000,'ok'],[1,11,'00001-00000002','2026-07-01',45000000,'ok']],issues:[]};
globalThis.fetch=async()=>Response.json(mock);
const dev=http.createServer(async(req,res)=>{
 const r=await worker.fetch(new Request('http://127.0.0.1'+req.url,{headers:{'oai-authenticated-user-id':'demo'}}),{MONOTRIBUTO_READ_KEY:'demo',SUPABASE_PUBLISHABLE_KEY:'demo'});
 res.writeHead(r.status,Object.fromEntries(r.headers));res.end((await r.text()).replace('Acceso privado','Prueba local'));
});
dev.listen(0,'127.0.0.1',()=>console.log('Local http://127.0.0.1:'+dev.address().port+'/'));

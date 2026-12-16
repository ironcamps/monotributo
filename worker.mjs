// El acceso a este servidor está limitado al propietario en el alojamiento.
const plantilla=/*PANEL_HTML*/null;
const endpoint='https://ofhiogczijhzkuqdjwvz.supabase.co/rest/v1/rpc/monotributo_panel_v1';
const headers={
  'Cache-Control':'private, no-store, max-age=0',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'X-Robots-Tag':'noindex, nofollow',
  'Content-Security-Policy':"default-src 'none'; base-uri 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; form-action 'none'; frame-ancestors 'none'"
};
function reply(body,status=200,mime='text/html'){
  return new Response(body,{status,headers:{...headers,'Content-Type':mime+'; charset=utf-8'}});
}
const iso=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x);
const amount=x=>Number.isSafeInteger(x)&&x>0;
function valid(d){
  const bill=([e,t,n,f,v,s])=>[0,1].includes(e)&&[0,11,211].includes(t)&&
    /^\d{5}-\d{8}$/.test(n)&&iso(f)&&['ok','fecha','importe'].includes(s)&&
    (s==='importe'?v===null:amount(v));
  const source=([f,v,s,i])=>iso(f)&&amount(v)&&/^Facturacion [a-zA-Z0-9 ]+$/.test(s)&&amount(i);
  return iso(d.date)&&iso(d.loaded)&&iso(d.since)&&amount(d.raw)&&
    d.people.length===2&&d.people.every(([name,c],i)=>name===['Diego','Lucía'][i]&&/^[A-K]$/.test(c)&&amount(d.rates[c]))&&
    Object.entries(d.rates).every(([k,v])=>/^[A-K]$/.test(k)&&amount(v))&&
    d.bills.every(r=>bill(r)&&r[5]!=='importe')&&d.issues.every(r=>bill(r)&&r[6].every(source));
}
export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(path==='/favicon.ico')return new Response(null,{status:204});
    if(path!=='/'&&path!=='/api/panel')return reply('Página inexistente',404);
    if(!['GET','HEAD'].includes(request.method))return reply('Solo lectura',405);
    // La plataforma autentica al visitante y aporta la identidad por solicitud.
    if(!request.headers.get('oai-authenticated-user-id')){
      return reply('<a href="/signin-with-chatgpt?returnTo=%2F" target="_top">Iniciar sesión con ChatGPT</a>',401);
    }
    if(request.method==='HEAD')return reply(null);
    const abort=new AbortController();
    const timer=setTimeout(()=>abort.abort(),18000);
    try{
      if(!env.MONOTRIBUTO_READ_KEY||!env.SUPABASE_PUBLISHABLE_KEY)throw Error('config');
      const resp=await fetch(endpoint,{
        method:'POST',redirect:'error',signal:abort.signal,
        headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json','Cache-Control':'no-store'},
        body:JSON.stringify({clave:env.MONOTRIBUTO_READ_KEY})
      });
      if(!resp.ok)throw Error('upstream');
      const d=await resp.json();
      if(!valid(d))throw Error('datos');
      const json=JSON.stringify(d).replaceAll('<','\\u003c');
      if(path==='/api/panel')return reply(json,200,'application/json');
      return reply(plantilla.replace('__DATOS__',()=>json));
    }catch{
      return reply('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Monotributo</title><main style="max-width:34em;margin:12vh auto;padding:24px;font:16px/1.55 system-ui;color:#123e40"><h1>Monotributo familiar</h1><p>No pudimos consultar el historial en Supabase. Tus datos no se modificaron.</p><a href="/">Volver a intentar</a></main></html>',503);
    }finally{clearTimeout(timer)}
  }
};

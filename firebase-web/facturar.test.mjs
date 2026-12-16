import test from 'node:test';
import assert from 'node:assert/strict';
import {route} from '../supabase/functions/monotributo-facturar/route.mjs';
import {arcaClient, AMBIENTES, validate, today, envelope} from '../supabase/functions/monotributo-facturar/arca.mjs';

const now = Math.floor(Date.now() / 1000);
const session = {sub:'persona', iat:now, auth_time:now, exp:now + 600, email:'persona@example.org', email_verified:true,
  firebase:{sign_in_provider:'google.com'}, aud:'proyecto', iss:'https://securetoken.google.com/proyecto'};
const emisores = [{cuit:'20000000001', punto_venta:3, cbu:'0000000000000000000017'}, {cuit:'27000000006', punto_venta:4, credencial:0}];
const env = ambiente => ({site:'ejemplo', project:'proyecto', allowed:session.email, ambiente, emisores});
const call = (body, headers = {}) => new Request('https://example.org/f', {method:'POST',
  headers:{origin:'https://ejemplo.web.app', authorization:'Bearer ' + 'x'.repeat(25), 'content-type':'application/json', ...headers},
  body:JSON.stringify(body)});
const d = today();
const factura = (extra = {}) => ({tipo:11, concepto:2, fecha:d, receptor:'30000000007', iva_receptor:1, importe:'125000.50',
  detalle:'Servicios', desde:d.slice(0, 8) + '01', hasta:d, vencimiento:d, ...extra});

// ARCA simulado: guarda cada pedido y responde según la operación.
function fakeArca({fail = null, reject = false} = {}) {
  const calls = [];
  let last = 41;
  const wrap = (op, inner) => `<?xml version="1.0"?><soap:Envelope xmlns:soap="s"><soap:Body><${op}Response xmlns="x"><${op}Result>${inner}</${op}Result></${op}Response></soap:Body></soap:Envelope>`;
  const post = async (url, action, body) => {
    const op = /<(\w+) xmlns=/.exec(body.split('<soap:Body>')[1])[1];
    calls.push({url, op, body});
    if (fail === op) throw Object.assign(Error('corte'), {name:'TimeoutError'});
    if (op === 'loginCms') {
      const ta = `<loginTicketResponse><header><expirationTime>${new Date(Date.now() + 43200e3).toISOString()}</expirationTime></header><credentials><token>TOK</token><sign>SIG</sign></credentials></loginTicketResponse>`;
      return {status:200, text:`<soap:Envelope xmlns:soap="s"><soap:Body><loginCmsResponse><loginCmsReturn>${ta.replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</loginCmsReturn></loginCmsResponse></soap:Body></soap:Envelope>`};
    }
    if (op === 'FEDummy') return {status:200, text:wrap(op, '<AppServer>OK</AppServer><DbServer>OK</DbServer><AuthServer>OK</AuthServer>')};
    if (op === 'FEParamGetPtosVenta') return {status:200, text:wrap(op, '<ResultGet><PtoVenta><Nro>3</Nro><EmisionTipo>CAE</EmisionTipo><Bloqueado>N</Bloqueado><FchBaja>NULL</FchBaja></PtoVenta><PtoVenta><Nro>4</Nro><EmisionTipo>CAE</EmisionTipo><Bloqueado>N</Bloqueado><FchBaja>NULL</FchBaja></PtoVenta></ResultGet>')};
    if (op === 'FEParamGetCondicionIvaReceptor') return {status:200, text:wrap(op, '<ResultGet><CondicionIvaReceptor><Id>1</Id><Desc>IVA Responsable Inscripto</Desc></CondicionIvaReceptor><CondicionIvaReceptor><Id>5</Id><Desc>Consumidor Final</Desc></CondicionIvaReceptor></ResultGet>')};
    if (op === 'FECompUltimoAutorizado') return {status:200, text:wrap(op, `<PtoVta>3</PtoVta><CbteTipo>11</CbteTipo><CbteNro>${last}</CbteNro>`)};
    if (op === 'FECAESolicitar') {
      const cuit = /<Cuit>(\d+)<\/Cuit>/.exec(body)[1], pv = /<PtoVta>(\d+)<\/PtoVta>/.exec(body)[1];
      const n = /<CbteDesde>(\d+)<\/CbteDesde>/.exec(body)[1];
      if (reject) return {status:200, text:wrap(op, `<FeCabResp><Cuit>${cuit}</Cuit><PtoVta>${pv}</PtoVta><CbteTipo>11</CbteTipo><Resultado>R</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><Resultado>R</Resultado><Observaciones><Obs><Code>10015</Code><Msg>Receptor inválido</Msg></Obs></Observaciones></FECAEDetResponse></FeDetResp>`)};
      last = Number(n);
      return {status:200, text:wrap(op, `<FeCabResp><Cuit>${cuit}</Cuit><PtoVta>${pv}</PtoVta><CbteTipo>11</CbteTipo><Resultado>A</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><DocNro>30000000007</DocNro><CbteDesde>${n}</CbteDesde><Resultado>A</Resultado><CAE>76123456789012</CAE><CAEFchVto>20261226</CAEFchVto></FECAEDetResponse></FeDetResp>`)};
    }
    if (op === 'FECompConsultar') {
      const f = factura(), c = s => s.replaceAll('-', '');
      return {status:200, text:wrap(op, `<ResultGet><Concepto>2</Concepto><DocTipo>80</DocTipo><DocNro>30000000007</DocNro><CbteDesde>42</CbteDesde><CbteHasta>42</CbteHasta><CbteFch>${c(f.fecha)}</CbteFch><ImpTotal>125000.5</ImpTotal><ImpTotConc>0</ImpTotConc><ImpNeto>125000.5</ImpNeto><ImpOpEx>0</ImpOpEx><ImpTrib>0</ImpTrib><ImpIVA>0</ImpIVA><FchServDesde>${c(f.desde)}</FchServDesde><FchServHasta>${c(f.hasta)}</FchServHasta><FchVtoPago>${c(f.vencimiento)}</FchVtoPago><MonId>PES</MonId><MonCotiz>1</MonCotiz><CondicionIVAReceptorId>1</CondicionIVAReceptorId><PtoVta>3</PtoVta><CbteTipo>11</CbteTipo><Resultado>A</Resultado><EmisionTipo>CAE</EmisionTipo><CodAutorizacion>76123456789012</CodAutorizacion><FchVto>20261226</FchVto></ResultGet>`)};
    }
    throw Error('operación ' + op);
  };
  return {post, calls};
}
function memoryStore() {
  const rows = new Map(), tickets = new Map();
  return {
    rows, tickets:{get:async (a, h) => tickets.get(a + h), put:async (a, h, t) => tickets.set(a + h, t)},
    store:{
      get:async id => rows.get(id) ? structuredClone(rows.get(id)) : null,
      pending:async (a, cuit, pv, tipo) => [...rows.values()].find(r => r.ambiente === a && r.cuit === cuit && r.pv === pv && r.tipo === tipo && r.estado === 'pendiente')?.id ?? null,
      reserve:async row => {
        if (rows.has(row.id) || [...rows.values()].some(r => r.ambiente === row.ambiente && r.cuit === row.cuit && r.pv === row.pv && r.tipo === row.tipo && r.numero === row.numero && r.estado !== 'rechazada')) return false;
        rows.set(row.id, {...structuredClone(row), estado:'pendiente', resultado:null, creada:'ahora'}); return true;
      },
      close:async (id, estado, resultado) => { const r = rows.get(id); if (r.estado === 'pendiente') Object.assign(r, {estado, resultado}); }
    }
  };
}
function setup(ambiente = 'homologacion', opts) {
  const arca = fakeArca(opts), mem = memoryStore();
  const client = arcaClient({ambiente, post:arca.post, tickets:mem.tickets, sign:async () => 'CMS'});
  const deps = {verify:async () => session, arca:client, store:mem.store, credential:async i => ({huella:String(i).repeat(64)})};
  return {arca, mem, run:async (body, headers) => { const r = await route(call(body, headers), env(ambiente), deps); return {status:r.status, body:await r.json()}; }};
}

test('Los endpoints dependen del ambiente', async () => {
  for (const amb of ['homologacion', 'produccion']) {
    const {arca, run} = setup(amb);
    const r = await run({accion:'emitir', emisor:0, id:'operacion-1', datos:factura()});
    assert.equal(r.status, 200);
    assert.equal(r.body.ambiente, amb);
    assert.equal(r.body.resultado.estado, amb === 'produccion' ? 'autorizada' : 'autorizada_homologacion');
    assert.equal(r.body.resultado.numero, 42);
    assert.equal(r.body.resultado.cae, '76123456789012');
    for (const c of arca.calls) assert.equal(c.url, c.op === 'loginCms' ? AMBIENTES[amb].wsaa : AMBIENTES[amb].wsfe);
  }
});
test('Sin ambiente válido no se emite', async () => {
  const r = await route(call({accion:'emitir', emisor:0, id:'operacion-1', datos:factura()}), env(''),
    {verify:async () => session, arca:null});
  assert.equal(r.status, 503);
  assert.throws(() => arcaClient({ambiente:'prod', post:null, tickets:null, sign:null}));
});
test('La sesión se valida antes de contactar a ARCA', async () => {
  const {arca} = setup();
  const r = await route(call({accion:'estado'}), env('homologacion'), {verify:async () => ({...session, email:'otro@example.org'}), arca:null});
  assert.equal(r.status, 403);
  assert.equal(arca.calls.length, 0);
});
test('El ticket WSAA se reutiliza entre pedidos y emisores con el mismo certificado', async () => {
  const {arca, run} = setup();
  await run({accion:'emitir', emisor:0, id:'operacion-1', datos:factura()});
  await run({accion:'iva', emisor:1});
  assert.equal(arca.calls.filter(c => c.op === 'loginCms').length, 1);
  assert.match(arca.calls.at(-1).body, /<Cuit>27000000006<\/Cuit>/);
});
test('Reintento con la misma clave no duplica y otra carga choca', async () => {
  const {arca, run} = setup();
  const a = await run({accion:'emitir', emisor:0, id:'operacion-1', datos:factura()});
  const b = await run({accion:'emitir', emisor:0, id:'operacion-1', datos:factura()});
  assert.deepEqual(a, b);
  assert.equal(arca.calls.filter(c => c.op === 'FECAESolicitar').length, 1);
  assert.equal((await run({accion:'emitir', emisor:0, id:'operacion-1', datos:factura({importe:'1.00'})})).status, 409);
  assert.equal((await run({accion:'emitir', emisor:1, id:'operacion-1', datos:factura()})).status, 409);
  assert.equal((await run({accion:'consultar', emisor:0, id:'operacion-1'})).body.resultado.cae, '76123456789012');
});
test('Un corte deja la serie pendiente y se concilia sin pedir otro CAE', async () => {
  const {arca, run} = setup('homologacion', {fail:'FECAESolicitar'});
  const r = await run({accion:'emitir', emisor:0, id:'operacion-1', datos:factura()});
  assert.equal(r.status, 202);
  assert.equal(r.body.resultado.estado, 'pendiente');
  assert.equal((await run({accion:'emitir', emisor:0, id:'operacion-2', datos:factura()})).status, 409);
  const c = await run({accion:'conciliar', emisor:0, id:'operacion-1'});
  assert.equal(c.status, 200);
  assert.equal(c.body.resultado.recuperada, true);
  assert.equal(arca.calls.filter(x => x.op === 'FECAESolicitar').length, 1);
});
test('Un rechazo explícito libera el número', async () => {
  const {mem, run} = setup('homologacion', {reject:true});
  const r = await run({accion:'emitir', emisor:0, id:'operacion-1', datos:factura()});
  assert.equal(r.status, 422);
  assert.equal(r.body.resultado.estado, 'rechazada');
  assert.equal(r.body.resultado.mensajes[0].codigo, '10015');
  assert.equal(mem.rows.get('operacion-1').estado, 'rechazada');
});
test('Validaciones locales antes de reservar', async () => {
  const {arca, run} = setup();
  for (const datos of [factura({receptor:'30000000008'}), factura({importe:'10'}), factura({iva_receptor:9}),
    factura({extra:1}), factura({tipo:211, transferencia:'XYZ'})]) {
    assert.equal((await run({accion:'emitir', emisor:0, id:'operacion-x', datos})).status, 422);
  }
  assert.equal(arca.calls.filter(c => c.op === 'FECAESolicitar').length, 0);
  assert.throws(() => validate(factura({tipo:211, transferencia:'SCA'}), {cuit:'20000000001', cbu:'123'}));
});
test('Estado informa ARCA y emisores sin exponer CUIT ni CBU', async () => {
  const {run} = setup();
  const r = await run({accion:'estado'});
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.resultado.arca, {app:'OK', db:'OK', auth:'OK'});
  assert.doesNotMatch(JSON.stringify(r.body), /20000000001|0000000000000000000017/);
});
test('El sobre SOAP escapa los valores', () => {
  assert.match(envelope('FECAESolicitar', {X:'<a&b>'}), /<X>&lt;a&amp;b&gt;<\/X>/);
});

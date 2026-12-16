// Emisión desde el sitio. Misma sesión de Google que el panel; una única cuenta habilitada.
import {response, session} from '../_shared/session.mjs';
import {Problem, check, validate, validCuit, detail, optionals, active, TYPES} from './arca.mjs';

const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
  .map(b => b.toString(16).padStart(2, '0')).join('');
// JSON estable: mismas claves en el mismo orden para comparar reintentos.
const stable = v => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']' :
  v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}' :
  JSON.stringify(v);
const fingerprint = (data, num, cfg) => sha256(stable({...detail(data, num), o:optionals(data, cfg), pv:cfg.punto_venta, cuit:cfg.cuit}));
const KEY = /^[A-Za-z0-9_-]{8,80}$/;

function show(row) {
  check(row, 'Solicitud inexistente.', 404);
  const obj = {id:row.id, creada:row.creada, emisor:row.emisor, punto_venta:row.pv, tipo:row.tipo, numero:row.numero,
    moneda:'PES', datos:row.datos, estado:row.estado, ...(row.resultado || {})};
  if (row.estado === 'pendiente') obj.aviso = 'No reenviar con otro ID. Usá Conciliar para consultar ARCA.';
  return obj;
}
const statusOf = estado => estado === 'rechazada' ? 422 : 200;

// store: get(id), pending(ambiente,cuit,pv,tipo), reserve(row) -> false si choca la serie o la clave, close(id,estado,resultado)
export async function submit({client, store, ambiente, index}, key, data, recover = false) {
  check(typeof key === 'string' && KEY.test(key), 'Usá un identificador de 8 a 80 letras, dígitos o guiones.');
  const cfg = client.cfg;
  let row = await store.get(key);
  if (row) check(row.ambiente === ambiente && row.cuit === cfg.cuit, 'Clave ya reservada.', 409);
  if (recover) { check(row, 'Solicitud inexistente.', 404); data = row.datos; }
  let num;
  if (row) {
    check(stable(row.datos) === stable(data), 'Clave ya utilizada con otros datos.', 409);
    if (row.estado !== 'pendiente') return [statusOf(row.estado), show(row)];
    check(row.pv === client.pv, 'Restablecé el punto de venta original.', 409);
    num = row.numero;
    check(row.huella === await fingerprint(data, num, cfg), 'Cambió la configuración del emisor.', 409);
  } else {
    validate(data, cfg);
    const pending = await store.pending(ambiente, cfg.cuit, client.pv, data.tipo);
    if (pending) throw new Problem(409, 'Hay una solicitud pendiente en esta serie. Conciliala primero.', pending);
    check(data.iva_receptor in await client.taxes(), 'Condición de IVA no admitida para clase C.');
    check((await client.points()).some(p => active(p, client.pv)),
      'Punto de venta ausente, bloqueado o dado de baja para web services.');
    num = await client.last(data.tipo) + 1;
    // Se confirma la reserva antes del intento remoto. Nunca repetir FECAESolicitar si existe la fila.
    const ok = await store.reserve({id:key, ambiente, emisor:index, cuit:cfg.cuit, pv:client.pv, tipo:data.tipo,
      numero:num, datos:data, huella:await fingerprint(data, num, cfg)});
    check(ok, 'Serie o clave en conflicto. Revisá el último autorizado.', 409);
  }
  let result;
  try { result = row ? await client.recover(data, num) : await client.issue(data, num); }
  catch (exc) {
    const obj = show(await store.get(key));
    obj.motivo = exc instanceof Problem ? exc.message : 'Sin confirmación de ARCA.';
    if (exc instanceof Problem && exc.details) obj.mensajes = exc.details;
    return [202, obj];
  }
  await store.close(key, result.estado, result);
  return [statusOf(result.estado), show(await store.get(key))];
}

// env: site, project, allowed, ambiente, emisores ([{cuit,punto_venta,cbu,credencial?}]);
// deps: verify, arca (cliente de arca.mjs), credential(i) -> {huella,...}, store.
export async function route(req, env, deps) {
  const {origin, reply} = await session(req, env, deps.verify);
  if (reply) return reply;
  const send = (status, resultado) => response(origin, status, {ambiente:env.ambiente, resultado});
  try {
    check(deps.arca && Array.isArray(env.emisores) && env.emisores.length, 'Emisión no configurada.', 503);
    const length = Number(req.headers.get('Content-Length') || 0);
    check(length <= 16000, 'Tamaño inválido.', 413);
    let body;
    try { body = await req.json(); } catch { throw new Problem(400, 'Se requiere JSON.'); }
    check(body && typeof body === 'object', 'Se requiere JSON.', 400);
    const {accion} = body;
    if (accion === 'estado') {
      let arca;
      try { arca = await deps.arca.dummy(); } catch (e) { arca = {error:e.message}; }
      return send(200, {emisores:env.emisores.map((e, i) => ({emisor:i, punto_venta:e.punto_venta, fce:!!e.cbu})), arca});
    }
    const index = body.emisor;
    check(Number.isInteger(index) && index >= 0 && index < env.emisores.length, 'Emisor inválido.', 404);
    const cfg = env.emisores[index];
    check(validCuit(cfg?.cuit) && Number.isInteger(cfg.punto_venta) && cfg.punto_venta >= 1 && cfg.punto_venta <= 99999,
      'Revisá CUIT y punto de venta del emisor en ARCA_EMISORES.', 503);
    const client = deps.arca.emisor(cfg, await deps.credential(cfg.credencial ?? index));
    const ctx = {client, store:deps.store, ambiente:env.ambiente, index};
    if (accion === 'iva') return send(200, await client.taxes());
    if (accion === 'ultimo') {
      check(TYPES.includes(body.tipo), 'tipo debe ser 11 o 211.');
      return send(200, {ultimo:await client.last(body.tipo), punto_venta:client.pv});
    }
    if (accion === 'consultar') {
      const row = KEY.test(body.id || '') ? await deps.store.get(body.id) : null;
      check(row && row.ambiente === env.ambiente && row.cuit === cfg.cuit, 'Solicitud inexistente.', 404);
      return send(200, show(row));
    }
    if (accion === 'emitir') return send(...await submit(ctx, body.id, body.datos));
    if (accion === 'conciliar') return send(...await submit(ctx, body.id, null, true));
    throw new Problem(404, 'Acción inexistente.');
  } catch (exc) {
    if (exc instanceof Problem) return send(exc.status, {error:exc.message, detalle:exc.details ?? null});
    return send(500, {error:'Fallo interno. Consultá el ID antes de volver a intentar.'});
  }
}

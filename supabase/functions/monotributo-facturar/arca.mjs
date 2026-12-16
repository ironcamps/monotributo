// WSAA y WSFEv1 de ARCA. Puerto de la herramienta local de homologación, con ambiente configurable.
// No depende de Deno ni de Node: la firma CMS, el transporte HTTP y el almacenamiento se inyectan.

export const AMBIENTES = {
  homologacion: {
    wsaa: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',
    wsfe: 'https://wswhomo.afip.gov.ar/wsfev1/service.asmx',
    autorizada: 'autorizada_homologacion'
  },
  produccion: {
    wsaa: 'https://wsaa.afip.gov.ar/ws/services/LoginCms',
    wsfe: 'https://servicios1.afip.gov.ar/wsfev1/service.asmx',
    autorizada: 'autorizada'
  }
};
const AA = 'http://wsaa.view.sua.dvadac.desein.afip.gov';
const FE = 'http://ar.gov.afip.dif.FEV1/';
export const TYPES = [11, 211];

export class Problem extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}
export const check = (ok, msg, status = 422) => { if (!ok) throw new Problem(status, msg); };

// Fecha de hoy en Buenos Aires (UTC-3, sin horario de verano).
export const today = (now = Date.now()) => new Date(now - 3 * 3600e3).toISOString().slice(0, 10);
const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const digits = (s, n) => typeof s === 'string' && s.length === n && /^\d+$/.test(s);

export function validCuit(s) {
  if (!digits(s, 11) || !['20','23','24','27','30','33','34'].includes(s.slice(0, 2))) return false;
  const w = [5,4,3,2,7,6,5,4,3,2,1];
  return [...s].reduce((t, c, i) => t + Number(c) * w[i], 0) % 11 === 0;
}
export function validCbu(s) {
  if (!digits(s, 22) || /^0+$/.test(s)) return false;
  const ok = (block, weights) => [...block].reduce((t, c, i) => t + Number(c) * Number(weights[i]), 0) % 10 === 0;
  return ok(s.slice(0, 8), '71397131') && ok(s.slice(8), '39713971397131');
}
const isoDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) &&
  new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

export function validate(data, cfg, now = today()) {
  check(data && typeof data === 'object' && !Array.isArray(data), 'Se requiere un objeto JSON.');
  const kind = data.tipo, concept = data.concepto;
  check(TYPES.includes(kind), 'tipo debe ser 11 o 211.');
  check([1, 2, 3].includes(concept), 'concepto debe ser 1, 2 o 3.');
  const fields = new Set(['tipo','concepto','fecha','receptor','iva_receptor','importe','detalle']);
  if (concept !== 1) ['desde','hasta','vencimiento'].forEach(f => fields.add(f));
  if (kind === 211) ['transferencia','vencimiento'].forEach(f => fields.add(f));
  const keys = Object.keys(data);
  check(keys.length === fields.size && keys.every(k => fields.has(k)),
    'Campos requeridos y admitidos: ' + [...fields].sort().join(', '));
  check(validCuit(data.receptor) && data.receptor !== cfg.cuit, 'CUIT receptor inválido.');
  check(Number.isInteger(data.iva_receptor) && data.iva_receptor > 0, 'Falta condición de IVA.');
  check(typeof data.importe === 'string' && /^(0|[1-9]\d{0,10})\.\d{2}$/.test(data.importe) &&
    cents(data.importe) > 0, 'Importe en pesos como texto, p. ej. "1234.50".');
  check(typeof data.detalle === 'string' && data.detalle.trim().length >= 1 && data.detalle.length <= 500,
    'El detalle debe tener de 1 a 500 caracteres.');
  for (const f of ['fecha','desde','hasta','vencimiento'].filter(f => fields.has(f)))
    check(isoDate(data[f]), 'Fecha inválida en ' + f + '. Usá AAAA-MM-DD.');
  const delta = days(data.fecha, now);
  if (concept !== 1) check(data.desde <= data.hasta, 'Período de servicios invertido.');
  else check(delta >= -5 && delta <= 5 && data.fecha.slice(0, 7) === now.slice(0, 7),
    'Productos: verificá el mes y el margen de cinco días.');
  if (fields.has('vencimiento')) check(data.vencimiento >= data.fecha, 'Vencimiento anterior a emisión.');
  if (kind === 211) {
    check(delta >= -5 && delta <= 1 && data.vencimiento >= now, 'Revisá fechas de la FCE.');
    check(['SCA','ADC'].includes(data.transferencia), 'Elegí SCA o ADC.');
    check(validCbu(cfg.cbu), 'Configurá el CBU del emisor para FCE.');
  } else check(delta >= -10 && delta <= 10, 'Fecha fuera del rango de servicios.');
}

export const cents = s => { const [a, b = '0'] = String(s).split('.'); return Number(a) * 100 + Number(b.padEnd(2, '0').slice(0, 2)); };
const compact = s => s.replaceAll('-', '');

export function detail(data, number) {
  const v = {Concepto:data.concepto, DocTipo:80, DocNro:data.receptor, CbteDesde:number, CbteHasta:number,
    CbteFch:compact(data.fecha), ImpTotal:data.importe, ImpTotConc:0, ImpNeto:data.importe,
    ImpOpEx:0, ImpTrib:0, ImpIVA:0};
  for (const [name, tag] of [['desde','FchServDesde'],['hasta','FchServHasta'],['vencimiento','FchVtoPago']])
    if (name in data) v[tag] = compact(data[name]);
  Object.assign(v, {MonId:'PES', MonCotiz:1, CondicionIVAReceptorId:data.iva_receptor});
  return v;
}
export function optionals(data, cfg) {
  return data.tipo === 211 ? [{Id:2101, Valor:cfg.cbu}, {Id:27, Valor:data.transferencia}] : [];
}

// XML mínimo: ARCA responde con estructuras simples y sin atributos relevantes.
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);
export const unescape = s => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e) => ({lt:'<',gt:'>',quot:'"',apos:"'",amp:'&'})[e]);
export function xml(values) {
  return Object.entries(values).map(([name, value]) => (Array.isArray(value) ? value : [value]).map(item =>
    `<${name}>${item && typeof item === 'object' ? xml(item) : esc(item)}</${name}>`).join('')).join('');
}
export function all(raw, name) {
  const re = new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'g');
  return [...raw.matchAll(re)].map(m => m[1]);
}
export const tag = (raw, name) => all(raw, name)[0];
const text = (raw, name) => { const t = raw === undefined ? undefined : tag(raw, name); return t === undefined ? undefined : unescape(t.trim()); };
const messages = (raw, name) => all(raw, name).map(e => ({codigo:text(e, 'Code'), mensaje:text(e, 'Msg')}));

export function envelope(op, params) {
  const ns = op === 'loginCms' ? AA : FE;
  return '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
    `<soap:Body><${op} xmlns="${ns}">${xml(params)}</${op}></soap:Body></soap:Envelope>`;
}

export function loginTicketRequest(now = Date.now()) {
  const t = ms => new Date(Math.floor(ms / 1000) * 1000).toISOString().replace('.000Z', 'Z');
  return '<?xml version="1.0" encoding="UTF-8"?><loginTicketRequest version="1.0"><header>' +
    `<uniqueId>${Math.floor(now / 1000)}</uniqueId><generationTime>${t(now - 300e3)}</generationTime>` +
    `<expirationTime>${t(now + 600e3)}</expirationTime></header><service>wsfe</service></loginTicketRequest>`;
}

// post(url, soapAction, body) -> {status, text}; sign(xml, cred) -> CMS en base64;
// tickets: {get(ambiente, huella), put(ambiente, huella, ticket)}.
export function arcaClient({ambiente, post, sign, tickets, now = () => Date.now()}) {
  const urls = AMBIENTES[ambiente];
  check(urls, 'Ambiente de ARCA no configurado.', 503);

  async function soap(op, params) {
    const auth = op === 'loginCms';
    let r;
    try { r = await post(auth ? urls.wsaa : urls.wsfe, auth ? '""' : `"${FE}${op}"`, envelope(op, params)); }
    catch (e) { throw new Problem(502, `Conexión fallida en ${op} (${e?.name || 'Error'}).`); }
    check(typeof r?.text === 'string' && r.text.length <= 2e6 && !/<!DOCTYPE/i.test(r.text), 'Respuesta inesperada de ARCA.', 502);
    const fault = tag(r.text, 'Fault');
    if (fault !== undefined) {
      const msg = (text(fault, 'faultstring') || text(fault, 'faultcode') || '').slice(0, 200);
      if (auth && /TA valido/i.test(msg))
        throw new Problem(503, 'ARCA ya entregó un ticket vigente para este certificado y no quedó guardado. Esperá a que venza (hasta 12 horas) o usá otro certificado.');
      throw new Problem(502, `Falla SOAP en ${op}: ${msg}`);
    }
    const node = tag(r.text, auth ? 'loginCmsReturn' : op + 'Result');
    check(r.status === 200 && node !== undefined, 'Respuesta inesperada en ' + op, 502);
    if (op !== 'FECAESolicitar' && all(node, 'Err').length) throw new Problem(502, op + ' devolvió errores.', messages(node, 'Err'));
    return node;
  }

  async function credentials(cred, cuit) {
    const cached = await tickets.get(ambiente, cred.huella);
    if (cached && Date.parse(cached.vence) > now() + 60e3) return {Token:cached.token, Sign:cached.sign, Cuit:cuit};
    const cms = await sign(loginTicketRequest(now()), cred);
    const ta = unescape(await soap('loginCms', {in0:cms}));
    const vence = text(ta, 'expirationTime'), token = text(ta, 'token'), signature = text(ta, 'sign');
    check(token && signature && Date.parse(vence) > now(), 'Ticket WSAA inválido.', 502);
    await tickets.put(ambiente, cred.huella, {token, sign:signature, vence:new Date(Date.parse(vence)).toISOString()});
    return {Token:token, Sign:signature, Cuit:cuit};
  }

  return {
    ambiente,
    dummy: async () => {
      const r = await soap('FEDummy', {});
      return {app:text(r, 'AppServer'), db:text(r, 'DbServer'), auth:text(r, 'AuthServer')};
    },
    emisor(cfg, cred) {
      const pv = cfg.punto_venta;
      const call = async (op, args) => soap(op, {Auth:await credentials(cred, cfg.cuit), ...args});
      return {
        cfg, pv,
        async points() {
          const r = await call('FEParamGetPtosVenta', {});
          return all(r, 'PtoVenta').map(p => ({Nro:text(p, 'Nro'), EmisionTipo:text(p, 'EmisionTipo'),
            Bloqueado:text(p, 'Bloqueado'), FchBaja:text(p, 'FchBaja')}));
        },
        async taxes() {
          const r = await call('FEParamGetCondicionIvaReceptor', {ClaseCmp:'C'});
          return Object.fromEntries(all(r, 'CondicionIvaReceptor').map(p => [Number(text(p, 'Id')), text(p, 'Desc')]));
        },
        async last(kind) {
          const r = await call('FECompUltimoAutorizado', {PtoVta:pv, CbteTipo:kind});
          const n = text(r, 'CbteNro') || '';
          check(/^\d{1,8}$/.test(n) && Number(n) < 99999999, 'Último número inválido.', 502);
          return Number(n);
        },
        async issue(data, number) {
          const det = detail(data, number), opt = optionals(data, cfg);
          if (opt.length) det.Opcionales = {Opcional:opt};
          const r = await call('FECAESolicitar', {FeCAEReq:{FeCabReq:{CantReg:1, PtoVta:pv, CbteTipo:data.tipo},
            FeDetReq:{FECAEDetRequest:det}}});
          const notes = [...messages(r, 'Err'), ...messages(r, 'Obs'), ...messages(r, 'Evt')];
          const cab = tag(r, 'FeCabResp'), d = tag(r, 'FECAEDetResponse');
          if (text(cab, 'Resultado') === 'R' && (d === undefined || text(d, 'Resultado') === 'R'))
            return {estado:'rechazada', mensajes:notes};
          check(d !== undefined && text(d, 'Resultado') === 'A' && text(cab, 'Resultado') === 'A' &&
            text(cab, 'Cuit') === cfg.cuit && text(cab, 'PtoVta') === String(pv) &&
            text(cab, 'CbteTipo') === String(data.tipo) && text(d, 'CbteDesde') === String(number) &&
            text(d, 'DocNro') === data.receptor, 'Respuesta sin confirmación inequívoca.', 502);
          return {...authorized(text(d, 'CAE'), text(d, 'CAEFchVto')), mensajes:notes};
        },
        async recover(data, number) {
          const r = await call('FECompConsultar', {FeCompConsReq:{CbteTipo:data.tipo, CbteNro:number, PtoVta:pv}});
          const d = tag(r, 'ResultGet');
          check(d !== undefined && text(d, 'Resultado') === 'A' && text(d, 'EmisionTipo') === 'CAE',
            'No se pudo verificar la autorización.', 502);
          const got = Object.fromEntries(all(d, 'Opcional').map(o => [text(o, 'Id'), text(o, 'Valor')]));
          for (const o of optionals(data, cfg)) check(got[String(o.Id)] === o.Valor, 'Opcionales FCE sin verificar.', 409);
          const expected = {...detail(data, number), PtoVta:pv, CbteTipo:data.tipo};
          for (const [name, value] of Object.entries(expected)) {
            const raw = text(d, name);
            const match = name.startsWith('Imp') || name === 'MonCotiz'
              ? raw !== undefined && Math.abs(Number(raw) * 100 - cents(value)) < 0.5 : raw === String(value);
            check(match, 'No coincide o falta ' + name + '. Revisar manualmente.', 409);
          }
          return {...authorized(text(d, 'CodAutorizacion'), text(d, 'FchVto')), recuperada:true};
        }
      };
    }
  };
  function authorized(code, until) {
    check(digits(code, 14) && digits(until, 8), 'Autorización incompleta.', 502);
    return {estado:urls.autorizada, cae:code, vence_cae:`${until.slice(0,4)}-${until.slice(4,6)}-${until.slice(6)}`};
  }
}

export const active = (p, pv) => String(p.Nro || '').replace(/^0+/, '') === String(pv) && p.Bloqueado === 'N' &&
  [undefined, null, '', 'NULL', '00000000'].includes(p.FchBaja);

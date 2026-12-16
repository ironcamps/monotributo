import {createRemoteJWKSet, jwtVerify} from 'npm:jose@5.10.0';
import forge from 'npm:node-forge@1.4.5';
import {route} from './route.mjs';
import {arcaClient, AMBIENTES, Problem} from './arca.mjs';
import {signTra} from './firma.mjs';

const env = (name: string) => Deno.env.get(name);
const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
async function verify(token: string, project: string) {
  const result = await jwtVerify(token, keys, {
    algorithms:['RS256'], issuer:'https://securetoken.google.com/' + project,
    audience:project, requiredClaims:['sub','auth_time','iat','exp']
  });
  return result.payload;
}

// ARCA_AMBIENTE elige los endpoints: homologacion o produccion. Sin valor válido no se emite.
const ambiente = env('ARCA_AMBIENTE') ?? '';
let emisores: unknown = null;
try { emisores = JSON.parse(env('ARCA_EMISORES') ?? 'null'); } catch { emisores = null; }

// Llamadas a funciones SECURITY DEFINER habilitadas solo para service_role (ver db/facturacion.sql).
async function rpc(fn: string, args: Record<string, unknown>) {
  const r = await fetch(env('SUPABASE_URL') + '/rest/v1/rpc/' + fn, {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
    headers:{apikey:env('SUPABASE_SERVICE_ROLE_KEY')!, Authorization:'Bearer ' + env('SUPABASE_SERVICE_ROLE_KEY'),
      'Content-Type':'application/json'},
    body:JSON.stringify(args)
  });
  if (r.status === 409) return false;
  if (!r.ok) throw Error('base de datos');
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}
const store = {
  get: (id: string) => rpc('arca_solicitud', {p_id:id}),
  pending: (amb: string, cuit: string, pv: number, tipo: number) =>
    rpc('arca_pendiente', {p_ambiente:amb, p_cuit:cuit, p_pv:pv, p_tipo:tipo}),
  reserve: (row: Record<string, unknown>) => rpc('arca_reservar', {p:row}),
  close: (id: string, estado: string, resultado: unknown) => rpc('arca_cerrar', {p_id:id, p_estado:estado, p_resultado:resultado}),
};
const tickets = {
  get: (amb: string, huella: string) => rpc('arca_ticket', {p_ambiente:amb, p_huella:huella}),
  put: (amb: string, huella: string, t: Record<string, string>) =>
    rpc('arca_guardar_ticket', {p_ambiente:amb, p_huella:huella, p_token:t.token, p_sign:t.sign, p_vence:t.vence}),
};

// Certificado y clave PEM por emisor: ARCA_CERT_1 / ARCA_KEY_1, ARCA_CERT_2 / ARCA_KEY_2.
async function credential(i: number) {
  const cert = env('ARCA_CERT_' + (i + 1))?.replaceAll('\\n', '\n'), key = env('ARCA_KEY_' + (i + 1))?.replaceAll('\\n', '\n');
  if (!cert || !key) throw new Problem(503, 'Faltan certificado o clave del emisor.');
  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(forge.pki.certificateFromPem(cert))).getBytes();
  return {cert, key, huella:forge.md.sha256.create().update(der).digest().toHex()};
}

async function post(url: string, action: string, body: string) {
  const r = await fetch(url, {method:'POST', redirect:'error', signal:AbortSignal.timeout(20000),
    headers:{'Content-Type':'text/xml; charset=utf-8', SOAPAction:action}, body});
  return {status:r.status, text:await r.text()};
}

const arca = ambiente in AMBIENTES
  ? arcaClient({ambiente, post, tickets, sign:(tra: string, c: {cert: string, key: string}) => signTra(forge, tra, c.cert, c.key)})
  : null;
const config = {
  project:env('MONO_FIREBASE_PROJECT'), site:env('MONO_FIREBASE_SITE'), allowed:env('MONO_GOOGLE_EMAIL'),
  ambiente, emisores
};
Deno.serve((req: Request) => route(req, config, {verify, arca, credential, store}));

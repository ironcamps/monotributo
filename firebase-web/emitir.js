// Emisión de comprobantes desde el panel. Habla solo con la función monotributo-facturar.
const endpoint = 'https://ofhiogczijhzkuqdjwvz.supabase.co/functions/v1/monotributo-facturar';
const PENDING = 'monotributo.emision.pendiente';
const form = `
<dialog id="emit" aria-labelledby="emittitle"><div class="row"><h2 id="emittitle">Emitir factura</h2><button type="button" aria-label="Cerrar" class="close" data-emit="close">×</button></div>
<p id="emitenv" class="pill"></p>
<form id="emitform">
<label>Emisor<select name="emisor" required></select></label>
<label>Comprobante<select name="tipo"><option value="11">Factura C</option><option value="211">Factura de Crédito Electrónica MiPyME C</option></select></label>
<label>Concepto<select name="concepto"><option value="2">Servicios</option><option value="1">Productos</option><option value="3">Productos y servicios</option></select></label>
<label>Fecha de emisión<input name="fecha" type="date" required></label>
<label>CUIT del receptor<input name="receptor" inputmode="numeric" pattern="[0-9]{11}" maxlength="11" placeholder="11 dígitos sin guiones" required autocomplete="off"></label>
<label>Condición de IVA del receptor<select name="iva_receptor" required><option value="">Cargando…</option></select></label>
<label>Importe total en pesos<input name="importe" inputmode="decimal" placeholder="Ej. 150000,00" required autocomplete="off"></label>
<label>Detalle<input name="detalle" maxlength="500" required autocomplete="off"></label>
<div data-show="servicios"><label>Servicio desde<input name="desde" type="date"></label><label>Servicio hasta<input name="hasta" type="date"></label></div>
<div data-show="vencimiento"><label>Vencimiento del pago<input name="vencimiento" type="date"></label></div>
<div data-show="fce"><label>Transferencia<select name="transferencia"><option value="SCA">Sistema de circulación abierta (SCA)</option><option value="ADC">Agente de depósito colectivo (ADC)</option></select></label></div>
<div id="emitout" aria-live="polite"></div>
<button type="submit" class="primary" id="emitgo">Revisar</button>
</form></dialog>`;

const money = s => { const t = String(s).trim().replace(/\./g, '').replace(',', '.'); return /^\d{1,11}(\.\d{1,2})?$/.test(t) ? Number(t).toFixed(2) : null; };
const todayAR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

export function mountEmitir({getToken, names}) {
  const root = document.getElementById('dashboard');
  root.insertAdjacentHTML('beforeend', form);
  const $ = id => document.getElementById(id), dialog = $('emit'), f = $('emitform'), out = $('emitout'), go = $('emitgo');
  const controls = root.querySelector('.heading .controls');
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'primary'; button.textContent = 'Emitir factura'; button.hidden = true;
  controls?.append(button);
  let ambiente = null, review = null;

  async function api(body) {
    const res = await fetch(endpoint, {method:'POST', headers:{Authorization:'Bearer ' + await getToken(), 'Content-Type':'application/json'},
      body:JSON.stringify(body), referrerPolicy:'no-referrer', cache:'no-store', redirect:'error', signal:AbortSignal.timeout(45000)});
    const json = await res.json().catch(() => ({}));
    return {status:res.status, ambiente:json.ambiente, r:json.resultado || {}};
  }
  const say = (...lines) => { out.replaceChildren(...lines.map(l => Object.assign(document.createElement('p'), {textContent:l}))); };
  const label = a => a === 'produccion' ? 'PRODUCCIÓN · comprobante con validez fiscal' : 'HOMOLOGACIÓN · prueba sin validez fiscal';

  function toggle() {
    const tipo = f.tipo.value, concepto = f.concepto.value;
    root.querySelector('[data-show="servicios"]').hidden = concepto === '1';
    root.querySelector('[data-show="vencimiento"]').hidden = concepto === '1' && tipo === '11';
    root.querySelector('[data-show="fce"]').hidden = tipo !== '211';
    review = null; go.textContent = 'Revisar'; out.replaceChildren();
  }
  function data() {
    const tipo = Number(f.tipo.value), concepto = Number(f.concepto.value), importe = money(f.importe.value);
    if (!importe) throw Error('Revisá el importe.');
    const d = {tipo, concepto, fecha:f.fecha.value, receptor:f.receptor.value.trim(), iva_receptor:Number(f.iva_receptor.value),
      importe, detalle:f.detalle.value.trim()};
    if (concepto !== 1) Object.assign(d, {desde:f.desde.value, hasta:f.hasta.value});
    if (concepto !== 1 || tipo === 211) d.vencimiento = f.vencimiento.value;
    if (tipo === 211) d.transferencia = f.transferencia.value;
    for (const [k, v] of Object.entries(d)) if (v === '' || Number.isNaN(v)) throw Error('Completá ' + k + '.');
    return d;
  }
  function show({status, r}) {
    review = null; go.textContent = 'Revisar';
    // Solo se conserva el pedido si quedó sin confirmar (202) o hubo un error del servidor.
    if (status !== 202 && status < 500) localStorage.removeItem(PENDING);
    if (status === 200 && r.cae) {
      say(`${label(ambiente)}`, `Comprobante ${String(r.punto_venta).padStart(5, '0')}-${String(r.numero).padStart(8, '0')} autorizado.`,
        `CAE ${r.cae}, vence el ${r.vence_cae.split('-').reverse().join('/')}.`);
    } else if (status === 202) {
      say('ARCA no confirmó la respuesta. No vuelvas a emitir: tocá Conciliar para consultar el resultado con el mismo pedido.', r.motivo || '');
      go.textContent = 'Conciliar';
    } else {
      if (localStorage.getItem(PENDING)) go.textContent = 'Conciliar';
      say(r.error || (r.estado === 'rechazada' ? 'ARCA rechazó el comprobante.' : 'No se pudo emitir.'),
        ...(r.mensajes || r.detalle || []).filter(m => m && m.mensaje).map(m => `${m.codigo}: ${m.mensaje}`));
    }
  }

  f.onchange = e => { if (['tipo', 'concepto'].includes(e.target.name)) toggle(); else if (review) { review = null; go.textContent = 'Revisar'; } };
  f.oninput = () => { if (review) { review = null; go.textContent = 'Revisar'; out.replaceChildren(); } };
  f.emisor.addEventListener('change', async () => {
    const r = await api({accion:'iva', emisor:Number(f.emisor.value)});
    f.iva_receptor.replaceChildren(new Option('Elegí una condición', ''),
      ...Object.entries(r.r).map(([id, desc]) => new Option(desc, id)));
  });
  dialog.addEventListener('click', e => { if (e.target.closest('[data-emit="close"]')) dialog.close(); });
  f.onsubmit = async e => {
    e.preventDefault();
    go.disabled = true;
    try {
      const saved = JSON.parse(localStorage.getItem(PENDING) || 'null');
      if (go.textContent === 'Conciliar' && saved) return show(await api({accion:'conciliar', emisor:saved.emisor, id:saved.id}));
      if (!review) {
        const d = data(), emisor = Number(f.emisor.value);
        review = {emisor, id:crypto.randomUUID(), datos:d};
        say(label(ambiente), `${names[emisor]} → CUIT ${d.receptor}`, `$ ${Number(d.importe).toLocaleString('es-AR', {minimumFractionDigits:2})} · ${f.tipo.selectedOptions[0].text}`,
          'Revisá los datos y confirmá para solicitar el CAE.');
        go.textContent = ambiente === 'produccion' ? 'Confirmar y emitir' : 'Confirmar prueba';
        return;
      }
      // El identificador se guarda antes de enviar para poder conciliar tras un corte o una recarga.
      localStorage.setItem(PENDING, JSON.stringify({emisor:review.emisor, id:review.id}));
      say('Solicitando autorización a ARCA…');
      show(await api({accion:'emitir', ...review}));
    } catch (err) {
      say(err.name === 'TimeoutError' || err instanceof TypeError ? 'Se cortó la conexión. Tocá Conciliar antes de volver a emitir.' : err.message);
      if (localStorage.getItem(PENDING)) go.textContent = 'Conciliar';
    } finally { go.disabled = false; }
  };
  button.onclick = () => {
    f.fecha.value ||= todayAR();
    if (localStorage.getItem(PENDING)) { go.textContent = 'Conciliar'; say('Hay un pedido sin confirmar. Conciliá antes de emitir otro.'); }
    dialog.showModal();
  };

  // Solo se muestra el botón si la función está configurada para la cuenta.
  api({accion:'estado'}).then(({status, ambiente:a, r}) => {
    if (status !== 200 || !Array.isArray(r.emisores)) return;
    ambiente = a;
    $('emitenv').textContent = label(a);
    f.emisor.replaceChildren(...r.emisores.map(e => new Option(names[e.emisor] ?? 'Emisor ' + (e.emisor + 1), e.emisor)));
    f.emisor.dispatchEvent(new Event('change'));
    toggle();
    button.hidden = false;
  }).catch(() => {});
}

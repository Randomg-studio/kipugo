// KipuGo · métricas de uso anónimas y «¿Te sirvió?».
// Sin cookies, sin guardar nada en el navegador, sin identificador y sin herramientas de terceros.
// Solo se envían conteos de una lista fija («alguien calculó un crédito vehicular», «inversión de 10 a 20 mil»), nunca montos exactos.
// Si el navegador pide «no rastrear» (Do Not Track o Global Privacy Control), no se envía nada.
const BASE = 'https://owtweebqlmoarbsvtiau.supabase.co/rest/v1/rpc/';
const CLAVE = 'sb_publishable_YvFAhbXHG1UxlXDnUny5Uw_sRVWE0Wv'; // clave pública (publishable): solo puede llamar a las funciones abiertas
const EN_VIVO = location.hostname === 'kipugo.flexgogroup.com';
const NO_RASTREAR = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1';

const enviados = new Set();   // cada dato cuenta una sola vez por visita
let pendientes = [];
window.__kipuMedidas = [];    // para revisar en local (no sale del navegador)

/** Cuenta un evento de la lista fija. detalle: tramo o tipo, nunca un dato exacto. */
export function contar(herramienta, evento, detalle = '') {
  const k = `${herramienta}|${evento}|${detalle}`;
  if (enviados.has(k)) return;
  enviados.add(k);
  pendientes.push([herramienta, evento, String(detalle)]);
  window.__kipuMedidas.push(k);
}

function enviar() {
  if (!pendientes.length) return;
  const lote = pendientes.splice(0, 60);
  if (!EN_VIVO || NO_RASTREAR) return;
  const cuerpo = new Blob([JSON.stringify(lote)], { type: 'text/plain' });
  try {
    if (!navigator.sendBeacon(`${BASE}kipugo_medir?apikey=${CLAVE}`, cuerpo)) throw new Error('beacon');
  } catch {
    fetch(`${BASE}kipugo_medir?apikey=${CLAVE}`, { method: 'POST', body: cuerpo, keepalive: true, credentials: 'omit' }).catch(() => {});
  }
}
setInterval(enviar, 15000);
addEventListener('pagehide', enviar);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') enviar(); });

async function rpc(nombre, datos) {
  if (!EN_VIVO) return nombre === 'kipugo_valorar' ? 'prueba-local' : null; // en local no se guarda nada
  const r = await fetch(BASE + nombre, {
    method: 'POST', credentials: 'omit',
    headers: { apikey: CLAVE, 'Content-Type': 'application/json' }, body: JSON.stringify(datos),
  });
  if (!r.ok) throw new Error('No se pudo guardar');
  return r.status === 204 ? null : r.json();
}

/** Arma «¿Te sirvió?» dentro de un .kg-valorar. tipo() devuelve el tipo de crédito o la etapa del negocio. */
export function montarValoracion(caja, herramienta, tipo) {
  const botones = [...caja.querySelectorAll('[data-valor]')];
  const zonaMotivo = caja.querySelector('.kg-val-motivo');
  const texto = caja.querySelector('textarea');
  const estado = caja.querySelector('.kg-val-estado');
  let id = null;
  const decir = (t) => { estado.textContent = t; estado.classList.toggle('oculto', !t); };
  botones.forEach((b) => b.addEventListener('click', async () => {
    if (id) return;
    botones.forEach((x) => { x.disabled = true; x.setAttribute('aria-pressed', String(x === b)); });
    try {
      id = await rpc('kipugo_valorar', { p_herramienta: herramienta, p_tipo: tipo(), p_valor: b.dataset.valor });
      zonaMotivo.classList.remove('oculto');
      decir('¡Gracias! Si quieres, cuéntanos por qué.');
      texto.focus();
    } catch {
      botones.forEach((x) => { x.disabled = false; x.setAttribute('aria-pressed', 'false'); });
      decir('No pudimos guardar tu nota. Prueba otra vez en un momento.');
    }
  }));
  caja.querySelector('.kg-val-enviar').addEventListener('click', async () => {
    const m = texto.value.trim();
    if (!m || !id) { zonaMotivo.classList.add('oculto'); return decir('¡Gracias! Tu nota nos ayuda a mejorar KipuGo.'); }
    try { await rpc('kipugo_valorar_motivo', { p_id: id, p_motivo: m.slice(0, 200) }); } catch { /* la nota ya quedó */ }
    zonaMotivo.classList.add('oculto');
    decir('¡Gracias! Tu nota nos ayuda a mejorar KipuGo.');
  });
}

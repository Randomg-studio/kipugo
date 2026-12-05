// Kipu · pantalla del chat guiado (K1). Todo ocurre en el navegador: lo que la persona escribe no se envía ni se guarda.
// Solo se cuenta, de forma anónima, QUÉ tipo de pregunta se hizo (crédito, calendario…), nunca el texto ni los números.
import { responder, EJEMPLOS } from './kipu-chat.js?v=5';
import { contar } from './medir.js?v=1';

const $ = (id) => document.getElementById(id);
const conversa = $('kc-conversa');
const form = $('kc-form');
const texto = $('kc-texto');
let memoria = null;
let ocupado = false;

function el(tag, props = {}, ...hijos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v);
  }
  n.append(...hijos.filter(Boolean));
  return n;
}

function chip(a) {
  if (a.href) return el('a', { class: 'kc-chip', href: a.href, text: a.texto });
  const b = el('button', { type: 'button', class: a.ir ? 'kc-chip ir' : 'kc-chip', text: a.texto });
  b.addEventListener('click', () => {
    if (a.preguntar) return preguntar(a.preguntar, 'sugerida');
    if (a.ir === 'simulador') {
      contar('chat', 'ir_simulador');
      const d = a.datos || {};
      const f = $('kg-form');
      f.dispatchEvent(new CustomEvent('kipu-llenar', { detail: { monto: d.monto, tea: +(d.tea * 100).toFixed(4), plazo: d.plazo, desgravamen: 0, seguroBien: 0, membresia: 0, comision: 0, gastosIniciales: 0 } }));
      $('simulador').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  });
  return b;
}

// «¿Te sirvió?» en cada respuesta: solo la nota y el tipo de pregunta, nunca lo escrito.
function valoracion(intencion) {
  const caja = el('div', { class: 'kc-val', role: 'group', 'aria-label': '¿Te sirvió esta respuesta?' }, el('span', { text: '¿Te sirvió?' }));
  const estado = el('span', { role: 'status' });
  const botones = ['buena', 'regular', 'mala'].map((v) => el('button', { type: 'button', 'aria-pressed': 'false', 'data-valor': v, text: v[0].toUpperCase() + v.slice(1) }));
  botones.forEach((b) => b.addEventListener('click', async () => {
    botones.forEach((x) => { x.disabled = true; x.setAttribute('aria-pressed', String(x === b)); });
    try {
      if (location.hostname === 'kipugo.flexgogroup.com') {
        const r = await fetch('https://owtweebqlmoarbsvtiau.supabase.co/rest/v1/rpc/kipugo_valorar', {
          method: 'POST', credentials: 'omit',
          headers: { apikey: 'sb_publishable_YvFAhbXHG1UxlXDnUny5Uw_sRVWE0Wv', 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_herramienta: 'chat', p_tipo: intencion, p_valor: b.dataset.valor }),
        });
        if (!r.ok) throw new Error('no');
      }
      estado.textContent = '¡Gracias!';
    } catch {
      botones.forEach((x) => { x.disabled = false; x.setAttribute('aria-pressed', 'false'); });
      estado.textContent = 'No se pudo guardar. Prueba otra vez.';
    }
  }));
  caja.append(...botones, estado);
  return caja;
}

function pintarRespuesta(r) {
  const b = el('div', { class: 'kc-burbuja' });
  if (r.pregunta) b.append(el('p', { class: 'kc-falta', text: r.pregunta }));
  else b.append(el('p', { class: 'kc-conc', text: r.conclusion }));
  if (r.calculo?.length) {
    const largo = r.calculo.some(([, v]) => v.length > 40);
    b.append(el('p', { class: 'kc-h', text: ['ruta', 'fraude'].includes(r.intencion) ? 'Paso a paso' : r.intencion === 'calendario' ? 'Datos' : ['prestamista', 'accion'].includes(r.intencion) ? 'Ejemplo' : 'Cálculo' }));
    const t = el('table', { class: largo ? 'kc-tabla texto' : 'kc-tabla' });
    t.append(el('tbody', {}, ...r.calculo.map(([k, v]) => el('tr', {}, el('th', { scope: 'row', text: k }), el('td', { text: v })))));
    b.append(t);
  }
  if (r.supuestos?.length) {
    b.append(el('p', { class: 'kc-h', text: 'Supuestos y límites' }));
    b.append(el('ul', { class: 'kc-sup' }, ...r.supuestos.map((s) => el('li', { text: s }))));
  }
  if (r.fuente) {
    const p = el('p', { class: 'kc-fuente' }, 'Fuente oficial: ');
    p.append(el('a', { href: r.fuente.url, target: '_blank', rel: 'noopener', text: `${r.fuente.texto} ↗` }));
    b.append(p);
  }
  if (r.estimado) b.append(el('p', { class: 'kc-estimado', text: 'Estimado educativo con tus números: no es asesoría ni una aprobación de crédito.' }));
  if (r.acciones?.length) b.append(el('div', { class: 'kc-acciones' }, ...r.acciones.map(chip)));
  if (!r.pregunta && ['credito', 'puedo', 'calendario', 'regimen', 'ruta', 'concepto', 'otra', 'corte', 'linea', 'deudas', 'ahorro', 'fraude', 'efectivo', 'prestamista', 'accion', 'vivienda', 'pais'].includes(r.intencion)) b.append(valoracion(r.intencion));
  return el('div', { class: 'kc-kipu' }, el('img', { src: 'img/kipu-isotipo.svg', width: '36', height: '41', alt: '' }), b);
}

function preguntar(q, origen = 'escrita') {
  const t = String(q || '').trim();
  if (!t || ocupado) return;
  ocupado = true;
  conversa.hidden = false;
  conversa.append(el('p', { class: 'kc-yo', text: t }));
  const { respuesta, memoria: m } = responder(t, memoria);
  memoria = m;
  contar('chat', 'pregunta', respuesta.intencion);
  if (origen !== 'escrita') contar('chat', 'ejemplo');
  if (respuesta.sinRespuesta) contar('chat', 'sin_respuesta');
  const nodo = pintarRespuesta(respuesta);
  conversa.append(nodo);
  nodo.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  ocupado = false;
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = texto.value;
  texto.value = '';
  ajustar();
  preguntar(q);
  texto.focus();
});
texto.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
});
function ajustar() { texto.style.height = 'auto'; texto.style.height = `${Math.min(texto.scrollHeight, 160)}px`; }
texto.addEventListener('input', ajustar);

$('kc-ejemplos').append(...EJEMPLOS.slice(0, 4).map((q) => {
  const b = el('button', { type: 'button', class: 'kc-chip', text: q });
  b.addEventListener('click', () => preguntar(q, 'ejemplo'));
  return b;
}));
contar('chat', 'abrir');

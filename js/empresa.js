// KipuGo · «Plan de mi empresa»: pantalla. Todo se calcula en el navegador: los números exactos no se guardan ni se envían.
// Solo se cuentan, de forma anónima y por rangos, qué pasos se usan (ver js/medir.js).
import { analizar, REGIMENES } from './kipu-empresa.js?v=1';
import { soles, pct } from './kipu-calculo.js?v=1';
import { contar, montarValoracion } from './medir.js?v=1';
import { rangoInversion, rangoVentasMes, rangoPuntos, rangoPayback } from './kipu-rangos.js?v=1';

// Datos de ejemplo para practicar (no son de ningún negocio real).
const EJEMPLO = {
  inversion: 25000, capitalTrabajo: 5000, precio: 8, costoVariable: 3.5, ventasDia: 90, diasMes: 26, puntos: 1, rampa: 3,
  costosFijos: 4500, sueldoDueno: 1500, regimen: 'rmt', metaGanancia: 3000, tasaAnual: 12, horizonte: 36,
};
const $ = (id) => document.getElementById(id);
const form = $('em-form');
let etapa = 'idea';
const ajuste = { precio: 0, ventas: 0, costos: 0 };
let editado = false, ultimo = null, espera = null; // ultimo: {ok, error} o {ok, d, a}
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

const leer = (v) => {
  const t = String(v ?? '').trim().replace(/\s/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.');
  return t === '' ? 0 : Number(t);
};
const entero = (x) => Math.ceil(x - 1e-9).toLocaleString('es-PE');
const solesRed = (x) => 'S/ ' + Math.round(x).toLocaleString('es-PE');

function llenar() {
  for (const [k, v] of Object.entries(EJEMPLO)) if (form.elements[k]) form.elements[k].value = v;
  const hoy = new Date(); const sig = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1);
  form.elements.inicio.value = `${sig.getFullYear()}-${String(sig.getMonth() + 1).padStart(2, '0')}`;
}

function ponerEtapa(e) {
  etapa = e;
  form.querySelectorAll('[data-etapa]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.etapa === e)));
  form.querySelectorAll('[data-etapas]').forEach((c) => c.classList.toggle('oculto', !c.dataset.etapas.split(' ').includes(e)));
  const anos = e === 'anos';
  $('e-inv-l').textContent = anos ? 'Inversión nueva que planeas' : 'Inversión inicial';
  $('e-inv-s').textContent = anos ? 'Una ampliación, un local nuevo o equipos. Déjalo en 0 si no planeas invertir.' : 'Equipos, local, trámites, primera mercadería.';
  $('e-vd-l').textContent = anos ? 'Ventas al día (tu promedio real)' : 'Ventas al día que esperas';
  if (anos) form.elements.rampa.value = 0;
}

function error(msg, campo) {
  if (msg) ultimo = { ok: false, error: ERRORES[campo?.name] || (msg.includes('cuesta más') ? 'costo' : 'formato') };
  form.querySelectorAll('input').forEach((i) => i.removeAttribute('aria-invalid'));
  $('em-error').textContent = msg || ''; $('em-error').classList.toggle('oculto', !msg);
  if (campo) campo.setAttribute('aria-invalid', 'true');
}

function datos() {
  const d = { regimen: form.elements.regimen.value, preciosConIgv: form.elements.preciosConIgv.checked, comprasConFactura: form.elements.comprasConFactura.checked };
  for (const k of ['inversion', 'capitalTrabajo', 'precio', 'costoVariable', 'ventasDia', 'diasMes', 'puntos', 'rampa', 'costosFijos', 'sueldoDueno', 'metaGanancia', 'tasaAnual', 'horizonte']) {
    d[k] = leer(form.elements[k].value);
    if (!Number.isFinite(d[k]) || d[k] < 0) { error('Revisa este dato: solo números, sin letras.', form.elements[k]); return null; }
  }
  if (d.precio <= 0) { error('Escribe el precio promedio de cada venta.', form.elements.precio); return null; }
  if (d.diasMes < 1 || d.diasMes > 31) { error('Los días de atención al mes van de 1 a 31.', form.elements.diasMes); return null; }
  if (d.horizonte < 1 || d.horizonte > 120) { error('Los meses a proyectar van de 1 a 120.', form.elements.horizonte); return null; }
  if (d.tasaAnual > 200) { error('La tasa para comparar parece muy alta.', form.elements.tasaAnual); return null; }
  d.puntos = Math.max(1, Math.round(d.puntos)); d.rampa = Math.round(d.rampa); d.horizonte = Math.round(d.horizonte);
  d.tasaAnual /= 100;
  if (etapa === 'anos') d.rampa = 0;
  return d;
}

function fechaPayback(n) {
  const [a, m] = (form.elements.inicio.value || '').split('-').map(Number);
  if (!a || !m) return '';
  const f = new Date(a, m - 1 + n - 1, 1);
  return `hacia ${MESES[f.getMonth()]} de ${f.getFullYear()}`;
}

function calcular() {
  form.querySelectorAll('[data-igv]').forEach((c) => c.classList.toggle('oculto', !REGIMENES[form.elements.regimen.value].conIgv));
  const d = datos(); if (!d) return;
  let a;
  try { a = analizar(d, ajuste); } catch { return error('Revisa los datos: alguno no es válido.'); }
  if (a.error === 'precio') return error('Con estos datos, cada venta te cuesta más de lo que cobras (sin IGV). Sube el precio o baja el costo de cada venta.', form.elements.costoVariable);
  error('');
  ultimo = { ok: true, d, a };
  pintar(d, a);
}

// Cuenta lo que la persona probó cuando deja de escribir 2 segundos. Solo tramos, nunca los montos exactos.
const ERRORES = { precio: 'precio', costoVariable: 'costo', diasMes: 'dias', horizonte: 'horizonte', tasaAnual: 'tasa' };
function medirLuego() {
  clearTimeout(espera);
  espera = setTimeout(() => {
    if (!editado || !ultimo) return;
    if (!ultimo.ok) return contar('empresa', 'error', ultimo.error);
    const { d, a } = ultimo, b = a.escenarios.base, p = a.p;
    contar('empresa', 'calculo_propio', etapa);
    contar('empresa', 'regimen', d.regimen);
    contar('empresa', 'inversion', rangoInversion(d.inversion + d.capitalTrabajo));
    contar('empresa', 'ventas_mes', rangoVentasMes(p.ventasDia * p.dias * p.precio));
    contar('empresa', 'puntos', rangoPuntos(p.puntos));
    contar('empresa', 'resultado', b.estable.ganancia >= 0 ? 'gana' : 'pierde');
    contar('empresa', 'payback', rangoPayback(b.payback, d.inversion + d.capitalTrabajo > 0));
  }, 2000);
}

// En qué paso del formulario llega la persona (para saber dónde se abandona).
function pasoDe(el) {
  let n = (el.closest('.kg-mas') || el.closest('.kg-campos'))?.previousElementSibling;
  while (n && !n.matches('h2.em-h')) n = n.previousElementSibling;
  return n ? n.textContent.trim().charAt(0) : null;
}

function pintar(d, a) {
  const eq = a.equilibrio, mt = a.meta, b = a.escenarios.base, p = a.p;
  $('r-eq-dia').textContent = solesRed(eq.ventasDia);
  $('r-eq-dia-u').textContent = `${entero(eq.unidadesDia)} ventas al día`;
  $('r-eq-mes').textContent = solesRed(eq.ventasMes);
  $('r-eq-punto').textContent = p.puntos > 1 ? `Por cada local: ${solesRed(eq.ventasDiaPunto)} al día (${entero(eq.unidadesDiaPunto)} ventas).` : `Son ${entero(eq.unidadesMes)} ventas al mes en ${p.dias} días de atención.`;
  if (mt) { $('r-mt-dia').textContent = solesRed(mt.ventasDia); $('r-mt-mes').textContent = solesRed(mt.ventasMes); }
  else { $('r-mt-dia').textContent = '—'; $('r-mt-mes').textContent = '—'; }
  const hoyDia = p.ventasDia * p.precio;
  const falta = mt ? mt.ventasDia - hoyDia : eq.ventasDia - hoyDia;
  $('r-frase').textContent = mt
    ? (falta > 0 ? `Con ${entero(p.ventasDia)} ventas al día vendes ${solesRed(hoyDia)}. Para tu meta te faltan ${solesRed(falta)} al día.` : `Con ${entero(p.ventasDia)} ventas al día (${solesRed(hoyDia)}) ya superas tu meta.`)
    : (falta > 0 ? `Con ${entero(p.ventasDia)} ventas al día todavía no cubres tus gastos: te faltan ${solesRed(falta)} al día.` : `Con ${entero(p.ventasDia)} ventas al día ya cubres tus gastos.`);

  const g = b.estable.ganancia;
  $('r-gan').textContent = soles(g);
  const inicial = p.inversion + p.capitalTrabajo;
  $('r-pay').textContent = inicial <= 0 ? 'Sin inversión' : b.payback ? `${b.payback} ${b.payback === 1 ? 'mes' : 'meses'}` : `Más de ${p.horizonte} meses`;
  $('r-pay-f').textContent = inicial > 0 && b.payback ? fechaPayback(b.payback) : '';
  $('r-van').textContent = inicial > 0 ? soles(b.van) : '—';
  $('r-tir').textContent = inicial > 0 && b.tirAnual !== null ? pct(b.tirAnual, 1) : '—';
  const tasa = pct(p.tasaAnual, 1);
  $('r-explica').textContent = inicial <= 0 ? 'Sin inversión no hay nada que recuperar: mira la ganancia de cada mes.'
    : b.van >= 0 ? `El VAN es positivo: en ${p.horizonte} meses este negocio te deja más que si tu dinero ganara ${tasa} al año en otro lado (el VAN ya incluye que al final recuperas el capital de trabajo).`
    : `El VAN es negativo: en ${p.horizonte} meses este negocio te deja menos que si tu dinero ganara ${tasa} al año en otro lado. Revisa precios, costos o ventas.`;
  const tope = $('r-tope');
  tope.classList.toggle('oculto', !a.superaTope);
  if (a.superaTope) tope.textContent = `Ojo: con estas ventas facturarías unos ${solesRed(a.ventasAnuales)} al año, más que el tope del ${REGIMENES[p.regimen].nombre} (${solesRed(a.tope)}). Tendrías que pasar a otro régimen; consulta con un contador.`;

  const filas = [
    ['Ventas al día', (e, k) => `${entero(p.ventasDia * k)} (${solesRed(p.ventasDia * k * p.precio)})`],
    ['Ganancia al mes', (e) => soles(e.estable.ganancia)],
    ['Impuesto al mes', (e) => soles(e.estable.impuesto)],
    ['Recuperas en', (e) => inicial <= 0 ? '—' : e.payback ? `${e.payback} meses` : `+${p.horizonte} meses`],
    ['VAN', (e) => inicial > 0 ? soles(e.van) : '—'],
  ];
  const esc = [[a.escenarios.pesimista, 0.8], [a.escenarios.base, 1], [a.escenarios.optimista, 1.2]];
  $('r-esc').replaceChildren(...filas.map(([n, f]) => {
    const tr = document.createElement('tr'); const th = document.createElement('th'); th.textContent = n; tr.append(th);
    esc.forEach(([e, k]) => { const td = document.createElement('td'); td.textContent = f(e, k); tr.append(td); });
    return tr;
  }));
  grafico(esc.map(([e]) => e), inicial);

  const pal = $('r-palancas');
  pal.replaceChildren(...a.palancas.map((x) => {
    const li = document.createElement('li'); const s = document.createElement('span'); s.textContent = x.nombre;
    const bb = document.createElement('b'); bb.textContent = `${x.delta >= 0 ? '+' : '−'}${soles(Math.abs(x.delta))} al mes`; li.append(s, bb); return li;
  }));

  const texto = `Hola, usé «Plan de mi empresa» de KipuGo (${etapa === 'idea' ? 'es una idea' : etapa === 'nueva' ? 'recién empecé' : 'tengo años'}). Para no perder necesito vender ${solesRed(eq.ventasDia)} al día. Con ${entero(p.ventasDia)} ventas al día ganaría ${soles(g)} al mes${inicial > 0 ? ` y recuperaría ${solesRed(inicial)} en ${b.payback ? b.payback + ' meses' : 'más de ' + p.horizonte + ' meses'}` : ''}. Quiero ayuda con mi plan.`;
  $('r-wsp').href = `https://wa.me/51917952528?text=${encodeURIComponent(texto)}`;
}

function grafico(escs, inicial) {
  const svg = $('r-graf'); const W = 600, H = 220, P = 28;
  const series = escs.map((e) => [-inicial, ...e.meses.map((m) => m.acumulado)]);
  const todos = series.flat(); const min = Math.min(0, ...todos), max = Math.max(0, ...todos);
  const n = series[0].length - 1; const x = (i) => P + (i / Math.max(1, n)) * (W - 2 * P);
  const y = (v) => H - P - ((v - min) / ((max - min) || 1)) * (H - 2 * P);
  const ns = 'http://www.w3.org/2000/svg';
  const el = (tag, at) => { const e = document.createElementNS(ns, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
  const hijos = [el('line', { x1: P, x2: W - P, y1: y(0), y2: y(0), stroke: '#9fb3ad', 'stroke-dasharray': '4 4' })];
  ['#C76B00', '#0E7C66', '#E3A322'].forEach((c, k) => hijos.push(el('polyline', { points: series[k].map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '), fill: 'none', stroke: c, 'stroke-width': k === 1 ? 3 : 2, 'stroke-linejoin': 'round' })));
  const t1 = el('text', { x: P, y: H - 6, 'font-size': 11, fill: '#4f655f' }); t1.textContent = 'Mes 0';
  const t2 = el('text', { x: W - P, y: H - 6, 'font-size': 11, fill: '#4f655f', 'text-anchor': 'end' }); t2.textContent = `Mes ${n}`;
  svg.replaceChildren(...hijos, t1, t2);
}

form.querySelectorAll('[data-etapa]').forEach((b) => b.addEventListener('click', () => { contar('empresa', 'etapa', b.dataset.etapa); ponerEtapa(b.dataset.etapa); calcular(); }));
form.addEventListener('input', (e) => {
  if (e.target.name === 'rubro') { if (e.target.value) contar('empresa', 'rubro', e.target.value); return; }
  const n = pasoDe(e.target); if (n && n !== '1') contar('empresa', 'paso', n);
  $('em-ejemplo').classList.add('oculto'); editado = true; calcular(); medirLuego();
});
form.addEventListener('change', (e) => { if (e.target.name !== 'rubro') calcular(); });
form.querySelector('.kg-mas').addEventListener('toggle', (e) => { if (e.target.open) contar('empresa', 'avanzadas'); });
form.addEventListener('submit', (e) => { e.preventDefault(); calcular(); });
for (const k of ['precio', 'ventas', 'costos']) {
  $(`d-${k}`).addEventListener('change', (e) => { const v = Number(e.target.value); if (v) contar('empresa', 'desliz', `${k}-${v > 0 ? 'sube' : 'baja'}`); });
  $(`d-${k}`).addEventListener('input', (e) => { ajuste[k] = Number(e.target.value); $(`o-${k}`).textContent = `${ajuste[k] > 0 ? '+' : ''}${ajuste[k]} %`; calcular(); });
}
$('r-imprimir').addEventListener('click', () => { contar('empresa', 'imprimir'); window.print(); });
$('r-wsp').addEventListener('click', () => contar('empresa', 'whatsapp'));
montarValoracion($('r-valorar'), 'empresa', () => etapa);
contar('empresa', 'abrir');

llenar();
ponerEtapa('idea');
calcular();

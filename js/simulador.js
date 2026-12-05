// Kipu · simulador de la portada. Todo se calcula en el navegador: los números exactos no se guardan ni se envían.
// Solo se cuentan, de forma anónima y por rangos, qué tipo de crédito se prueba (ver js/medir.js).
import { simular, soles, pct } from './kipu-calculo.js?v=1';
import { contar, montarValoracion } from './medir.js?v=1';
import { rangoMontoCredito, rangoPlazo, rangoTea } from './kipu-rangos.js?v=1';

// Datos de ejemplo para practicar (no son tasas de ninguna entidad).
const EJEMPLOS = {
  consumo:     { monto: 10000,  tea: 30, plazo: 24,  desgravamen: 0.07, seguroBien: 0,   membresia: 0,   comision: 0, gastosIniciales: 0 },
  vehicular:   { monto: 40000,  tea: 14, plazo: 60,  desgravamen: 0.05, seguroBien: 120, membresia: 0,   comision: 0, gastosIniciales: 0 },
  hipotecario: { monto: 200000, tea: 9,  plazo: 240, desgravamen: 0.03, seguroBien: 60,  membresia: 0,   comision: 0, gastosIniciales: 1500 },
  tarjeta:     { monto: 3000,   tea: 60, plazo: 12,  desgravamen: 0.08, seguroBien: 0,   membresia: 150, comision: 0, gastosIniciales: 0 },
};
const NOMBRES = { consumo: 'de consumo', vehicular: 'vehicular', hipotecario: 'hipotecario', tarjeta: 'con tarjeta en cuotas' };
const COLORES = { capital: '#06264C', interes: '#0075AB', seguros: '#00C4D1', comisiones: '#F5A900', gastos: '#00AEAF' };

const $ = (id) => document.getElementById(id);
const form = $('kg-form');
let tipo = 'consumo';
let editado = false, ultimo = null, espera = null; // ultimo: {ok, campo, v}

const leerNumero = (v) => {
  const t = String(v ?? '').trim().replace(/\s/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.');
  return t === '' ? 0 : Number(t);
};

function datosDe(t, valores) {
  return {
    monto: valores.monto, tea: valores.tea / 100, plazo: valores.plazo,
    desgravamen: valores.desgravamen / 100,
    seguroBien: t === 'vehicular' || t === 'hipotecario' ? valores.seguroBien : 0,
    membresia: t === 'tarjeta' ? valores.membresia : 0,
    comision: valores.comision, gastosIniciales: valores.gastosIniciales,
  };
}

function frase(r) {
  const por100 = (r.costoTotal / r.entrada.monto) * 100;
  return `Por cada S/ 100 que te prestan, devuelves ${soles(por100)}.`;
}

function pintarMuestra() {
  if (!$('kg-m-titulo')) return; // la portada con el ejemplo se cambió por el chat (5-dic)
  const e = EJEMPLOS.vehicular;
  const r = simular(datosDe('vehicular', e));
  $('kg-m-titulo').textContent = `Vehicular de ${soles(e.monto)} en ${e.plazo} cuotas`;
  $('kg-m-tcea').textContent = pct(r.tcea);
  $('kg-m-tea').textContent = pct(r.entrada.tea);
  $('kg-m-total').textContent = soles(r.costoTotal);
  $('kg-m-frase').textContent = frase(r);
}

function llenar(t) {
  const e = EJEMPLOS[t];
  for (const [k, v] of Object.entries(e)) {
    const campo = form.elements[k];
    if (campo) campo.value = String(v).replace('.', '.');
  }
  form.querySelectorAll('[data-solo]').forEach((c) => c.classList.toggle('oculto', !c.dataset.solo.split(' ').includes(t)));
  form.querySelectorAll('.kg-tipos button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tipo === t)));
  $('kg-ejemplo').classList.remove('oculto');
}

function mostrarError(msg, campo) {
  form.querySelectorAll('input').forEach((i) => i.removeAttribute('aria-invalid'));
  const p = $('kg-error');
  if (!msg) { p.classList.add('oculto'); p.textContent = ''; return; }
  ultimo = { ok: false, campo: campo ? campo.name : 'formato' };
  p.textContent = msg; p.classList.remove('oculto');
  if (campo) campo.setAttribute('aria-invalid', 'true');
}

function calcular() {
  const v = {};
  for (const k of ['monto', 'tea', 'plazo', 'desgravamen', 'seguroBien', 'membresia', 'comision', 'gastosIniciales']) {
    v[k] = leerNumero(form.elements[k].value);
    if (!Number.isFinite(v[k]) || v[k] < 0) return mostrarError('Revisa este dato: solo números, sin letras.', form.elements[k]);
  }
  if (v.monto <= 0) return mostrarError('Escribe el monto que te prestan.', form.elements.monto);
  if (v.tea > 1000) return mostrarError('La TEA parece demasiado alta. Escríbela en porcentaje, por ejemplo 25.', form.elements.tea);
  if (!Number.isInteger(v.plazo) || v.plazo < 1 || v.plazo > 480) return mostrarError('El número de cuotas debe ser un número entero entre 1 y 480.', form.elements.plazo);
  if (v.desgravamen > 5) return mostrarError('El desgravamen es mensual y suele ser menor que 1 %. Revisa la hoja resumen.', form.elements.desgravamen);
  if (v.gastosIniciales >= v.monto) return mostrarError('Los gastos al inicio no pueden ser mayores que el monto.', form.elements.gastosIniciales);
  let r;
  try { r = simular(datosDe(tipo, v)); } catch { return mostrarError('Revisa los datos: alguno no es válido.'); }
  mostrarError('');
  ultimo = { ok: true, v };
  pintar(r);
}

// Cuenta lo que la persona probó cuando deja de escribir 2 segundos (así no se cuentan los números a medio escribir).
const ERRORES = { monto: 'monto', tea: 'tea', plazo: 'plazo', desgravamen: 'desgravamen', gastosIniciales: 'gastos' };
function medirLuego() {
  clearTimeout(espera);
  espera = setTimeout(() => {
    if (!editado || !ultimo) return;
    if (!ultimo.ok) return contar('credito', 'error', ERRORES[ultimo.campo] || 'formato');
    contar('credito', 'calculo_propio', tipo);
    contar('credito', 'monto', rangoMontoCredito(ultimo.v.monto));
    contar('credito', 'plazo', rangoPlazo(ultimo.v.plazo));
    contar('credito', 'tea', rangoTea(ultimo.v.tea));
  }, 2000);
}

function pintar(r) {
  const t = r.totales;
  $('r-tcea').textContent = pct(r.tcea);
  const dif = r.tcea - r.entrada.tea;
  $('r-dif').textContent = dif > 0.00005 ? `${pct(dif)} más que la TEA de ${pct(r.entrada.tea)}` : `Igual a la TEA: no hay otros cargos`;
  $('r-cuota').textContent = soles(r.cuotaPrimera);
  $('r-total').textContent = soles(r.costoTotal);
  $('r-costo').textContent = soles(r.costoDelCredito);
  $('r-frase').textContent = frase(r);

  const partes = [
    ['Capital', r.entrada.monto, COLORES.capital],
    ['Intereses', t.interes, COLORES.interes],
    ['Seguros', t.desgravamen + t.seguroBien, COLORES.seguros],
    ['Comisiones y membresía', t.comisiones + t.membresia, COLORES.comisiones],
    ['Gastos al inicio', r.gastosIniciales, COLORES.gastos],
  ];
  const total = partes.reduce((s, p) => s + p[1], 0);
  $('r-barra').replaceChildren(...partes.filter((p) => p[1] > 0).map(([, val, c]) => {
    const i = document.createElement('i'); i.style.width = `${(val / total) * 100}%`; i.style.background = c; return i;
  }));
  $('r-leyenda').replaceChildren(...partes.map(([nombre, val, c]) => {
    const li = document.createElement('li'); li.style.setProperty('--c', c);
    const s = document.createElement('span'); s.textContent = nombre;
    const b = document.createElement('b'); b.textContent = soles(val);
    li.append(s, b); return li;
  }));
  $('r-itf').textContent = `Aparte, si pagas desde una cuenta, el ITF (0.005 %) sumaría unos ${soles(t.itf)} en todo el crédito. Es un impuesto y no entra en la TCEA.`;

  const filas = r.filas.map((f) => {
    const tr = document.createElement('tr');
    const celdas = [f.n, f.amortizacion, f.interes, f.desgravamen + f.seguroBien, f.comision + f.membresia, f.pago, Math.max(0, f.saldoInicial - f.amortizacion)];
    celdas.forEach((c, i) => { const td = document.createElement('td'); td.textContent = i === 0 ? c : soles(c).replace('S/ ', ''); tr.append(td); });
    return tr;
  });
  $('r-tabla').replaceChildren(...filas);

  const texto = `Hola, usé el simulador de Kipu. Crédito ${NOMBRES[tipo]} de ${soles(r.entrada.monto)}, TEA ${pct(r.entrada.tea)}, ${r.entrada.plazo} cuotas. Me sale una TCEA de ${pct(r.tcea)} y pagaría ${soles(r.costoTotal)} en total. Quiero mi plan.`;
  $('r-wsp').href = `https://wa.me/51917952528?text=${encodeURIComponent(texto)}`;
}

form.querySelectorAll('.kg-tipos button').forEach((b) => b.addEventListener('click', () => { tipo = b.dataset.tipo; contar('credito', 'tipo', tipo); llenar(tipo); calcular(); }));
// El chat llena el formulario con los datos de la conversación (js/chat.js).
form.addEventListener('kipu-llenar', (e) => { tipo = 'consumo'; llenar(tipo); for (const [k, v] of Object.entries(e.detail)) if (form.elements[k]) form.elements[k].value = String(v); $('kg-ejemplo').classList.add('oculto'); calcular(); });
form.addEventListener('input', () => { $('kg-ejemplo').classList.add('oculto'); editado = true; calcular(); medirLuego(); });
form.addEventListener('submit', (e) => { e.preventDefault(); calcular(); });
$('r-imprimir').addEventListener('click', () => { contar('credito', 'imprimir'); document.querySelector('.kg-cron').open = true; window.print(); });
$('r-wsp').addEventListener('click', () => contar('credito', 'whatsapp'));
document.querySelector('.kg-cron').addEventListener('toggle', (e) => { if (e.target.open) contar('credito', 'cronograma'); });
document.querySelectorAll('a[href="empresa.html"]').forEach((a) => a.addEventListener('click', () => contar('credito', 'ir_empresa')));
montarValoracion($('r-valorar'), 'credito', () => tipo);
contar('credito', 'abrir');

pintarMuestra();
llenar(tipo);
calcular();

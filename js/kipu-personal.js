// Kipu · calculadoras de finanzas personales (5-dic-2026). Sin IA, sin red y sin cifras externas:
// solo hacen cuentas con los números que escribe la persona. Las reglas de referencia (30 % de la línea, 50-30-20)
// se presentan como referencias de uso común, no como normas peruanas.
import { teaATem } from './kipu-calculo.js';

const num = (v, nombre, { min = 0, max = 1e9, entero = false } = {}) => {
  const x = Number(v);
  if (!Number.isFinite(x) || x < min || x > max || (entero && !Number.isInteger(x))) throw new RangeError(`Dato no válido: ${nombre}`);
  return x;
};

// ── Tarjeta: ¿cuándo me conviene comprar según mi fecha de corte? ────────────────────────────────────
const diaEn = (anio, mes, dia) => new Date(anio, mes, Math.min(dia, new Date(anio, mes + 1, 0).getDate()));
const DIA_MS = 86400000;
const dias = (a, b) => Math.round((b - a) / DIA_MS);

/**
 * corte y pago: días del mes (1-31) de la fecha de cierre (corte) y de la fecha límite de pago.
 * compra (opcional): fecha de la compra. Devuelve cuántos días hay hasta pagar sin intereses (si se paga el total del mes).
 */
export function fechasTarjeta({ corte, pago, compra = null, hoy = new Date() }) {
  corte = num(corte, 'día de corte', { min: 1, max: 31, entero: true });
  pago = num(pago, 'día de pago', { min: 1, max: 31, entero: true });
  if (corte === pago) throw new RangeError('Dato no válido: el corte y el pago no pueden ser el mismo día');
  const base = compra ? new Date(compra) : new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const cuentaPara = (f) => {
    let c = diaEn(f.getFullYear(), f.getMonth(), corte);
    if (c < f) c = diaEn(f.getFullYear(), f.getMonth() + 1, corte);           // el próximo corte (el mismo día cuenta)
    let p = diaEn(c.getFullYear(), c.getMonth(), pago);
    if (p <= c) p = diaEn(c.getFullYear(), c.getMonth() + 1, pago);           // el pago siempre va después del corte
    return { corte: c, pago: p, dias: dias(f, p) };
  };
  const ahora = cuentaPara(base);
  const mejor = new Date(ahora.corte.getTime() + DIA_MS);                     // el día siguiente al corte
  const despues = cuentaPara(mejor);
  const entreCorteYPago = dias(ahora.corte, ahora.pago);
  return { compra: base, ...ahora, mejorDia: mejor, diasMejorDia: despues.dias, pagoMejorDia: despues.pago, entreCorteYPago };
}

// ── Uso de la línea ──────────────────────────────────────────────────────────────────────────────────
export const USO_REFERENCIA = { bajo: 0.10, medio: 0.30 };
export function usoLinea({ linea, deuda }) {
  linea = num(linea, 'línea de crédito', { min: 1 });
  deuda = num(deuda, 'lo que debes en la tarjeta');
  const uso = deuda / linea;
  const nivel = uso <= USO_REFERENCIA.bajo ? 'bajo' : uso <= USO_REFERENCIA.medio ? 'medio' : 'alto';
  return { linea, deuda, uso, nivel, disponible: Math.max(0, linea - deuda), hasta30: linea * USO_REFERENCIA.medio, hasta10: linea * USO_REFERENCIA.bajo };
}

// ── Plan para salir de deudas: avalancha (primero la tasa más alta) o bola de nieve (primero la más chica) ──
/**
 * deudas: [{ nombre, saldo, tea, minimo }] (tea en decimal). extra: lo que se puede poner de más cada mes.
 * Se paga el mínimo en todas y todo lo extra (más los mínimos de las que ya terminaste) a una sola.
 */
export function planDeudas({ deudas, extra = 0, metodo = 'avalancha' }) {
  if (!Array.isArray(deudas) || !deudas.length || deudas.length > 20) throw new RangeError('Dato no válido: lista de deudas');
  extra = num(extra, 'pago extra');
  const ds = deudas.map((d, i) => ({
    nombre: String(d.nombre || `Deuda ${i + 1}`).slice(0, 40),
    saldo: num(d.saldo, 'saldo', { min: 0.01 }), tem: teaATem(num(d.tea, 'TEA', { max: 10 })), tea: d.tea,
    minimo: num(d.minimo, 'pago mínimo o cuota', { min: 0.01 }), termina: null, intereses: 0,
  }));
  const orden = [...ds].sort(metodo === 'bola' ? (a, b) => a.saldo - b.saldo || b.tea - a.tea : (a, b) => b.tea - a.tea || a.saldo - b.saldo);
  const presupuesto = ds.reduce((s, d) => s + d.minimo, 0) + extra;
  let mes = 0, intereses = 0;
  while (ds.some((d) => d.saldo > 0.005)) {
    mes++;
    if (mes > 600) return { posible: false, motivo: 'Con estos pagos la deuda no baja: los intereses son más que lo que pagas. Hay que pagar más o renegociar.', presupuesto };
    for (const d of ds) if (d.saldo > 0) { const i = d.saldo * d.tem; d.saldo += i; d.intereses += i; intereses += i; }
    let libre = presupuesto;
    for (const d of ds) if (d.saldo > 0) { const p = Math.min(d.minimo, d.saldo); d.saldo -= p; libre -= p; }
    for (const d of orden) {
      if (libre <= 0) break;
      if (d.saldo > 0) { const p = Math.min(libre, d.saldo); d.saldo -= p; libre -= p; }
    }
    for (const d of ds) if (d.saldo <= 0.005 && d.termina === null) { d.saldo = 0; d.termina = mes; }
  }
  return {
    posible: true, metodo, meses: mes, intereses, presupuesto,
    orden: orden.map((d) => ({ nombre: d.nombre, termina: d.termina, intereses: d.intereses })),
  };
}

/** Compara avalancha y bola de nieve con los mismos datos. */
export function compararPlanes(datos) {
  const clon = () => datos.deudas.map((d) => ({ ...d }));
  return { avalancha: planDeudas({ ...datos, deudas: clon(), metodo: 'avalancha' }), bola: planDeudas({ ...datos, deudas: clon(), metodo: 'bola' }) };
}

// ── «Págate primero» y la referencia 50-30-20 ────────────────────────────────────────────────────────
export function presupuesto({ ingreso, ahorroPct = 0.20 }) {
  ingreso = num(ingreso, 'ingreso del mes', { min: 1 });
  ahorroPct = num(ahorroPct, 'porcentaje de ahorro', { max: 0.9 });
  const necesidades = ingreso * 0.50;
  const ahorro = ingreso * ahorroPct;
  return { ingreso, necesidades, gustos: Math.max(0, ingreso - necesidades - ahorro), ahorro, ahorroPct, inicio5: ingreso * 0.05, anual: ahorro * 12 };
}

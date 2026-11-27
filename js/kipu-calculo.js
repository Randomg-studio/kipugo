// KipuGo · motor de cálculo de créditos en cuotas (sin IA, sin red).
// Fuente de la TCEA: Reglamento de Gestión de Conducta de Mercado del Sistema Financiero,
// Resolución SBS N.° 3274-2017, Anexo N.° 1: TCEA = (1 + i_t)^k − 1, donde i_t es la tasa de costo
// efectivo del periodo (la que iguala el monto recibido con todas las cuotas, que incluyen interés,
// seguros, comisiones y gastos) y k es el número de cuotas en un año. Se supone pago puntual.
// Cuota fija de capital e interés por el método francés. Todo en soles, cuotas mensuales.

export const ITF_TASA = 0.00005; // 0.005 % (Ley 29667). Se muestra aparte: es un impuesto, no un cobro del banco.

/** TEA (0.20 = 20 %) → TEM equivalente con meses iguales (1/12 de año). */
export function teaATem(tea) {
  return Math.pow(1 + tea, 1 / 12) - 1;
}

/** Tasa del periodo → tasa anual efectiva con k periodos al año. */
export function anualizar(tasaPeriodo, k = 12) {
  return Math.pow(1 + tasaPeriodo, k) - 1;
}

/** Cuota fija de capital + interés (método francés). */
export function cuotaFrancesa(capital, tem, n) {
  if (tem === 0) return capital / n;
  return (capital * tem) / (1 - Math.pow(1 + tem, -n));
}

/** Tasa por periodo que hace: recibido = Σ pagos[k] / (1+i)^(k+1). Bisección (estable y simple). */
export function tasaInterna(recibido, pagos) {
  const vp = (i) => pagos.reduce((s, p, k) => s + p / Math.pow(1 + i, k + 1), 0);
  const total = pagos.reduce((s, p) => s + p, 0);
  if (!(recibido > 0) || total <= recibido) return 0;
  let bajo = 0, alto = 1;
  while (vp(alto) > recibido && alto < 1e3) alto *= 2;
  for (let paso = 0; paso < 200; paso++) {
    const medio = (bajo + alto) / 2;
    if (vp(medio) > recibido) bajo = medio; else alto = medio;
  }
  return (bajo + alto) / 2;
}

function numero(v, nombre, { min = 0, max = Infinity, entero = false } = {}) {
  const x = Number(v);
  if (!Number.isFinite(x) || x < min || x > max || (entero && !Number.isInteger(x))) {
    throw new RangeError(`Dato no válido: ${nombre}`);
  }
  return x;
}

/**
 * Simula un crédito en cuotas mensuales.
 * @param {object} d
 * @param {number} d.monto            Monto que te prestan (S/).
 * @param {number} d.tea              TEA en decimal (0.18 = 18 %).
 * @param {number} d.plazo            Número de cuotas mensuales.
 * @param {number} [d.desgravamen]    Seguro de desgravamen, % mensual sobre el saldo, en decimal (0.0005 = 0.05 %).
 * @param {number} [d.seguroBien]     Seguro del bien (auto o casa): monto fijo mensual en S/.
 * @param {number} [d.comision]       Comisiones o gastos fijos por cuota (S/), p. ej. envío de estado de cuenta.
 * @param {number} [d.gastosIniciales] Gastos que se descuentan o pagas al inicio (tasación, notaría…), S/.
 * @param {number} [d.membresia]      Membresía anual de tarjeta (S/), va en las cuotas 12, 24, …
 */
export function simular(d) {
  const monto = numero(d.monto, 'monto', { min: 1, max: 1e8 });
  const tea = numero(d.tea, 'TEA', { min: 0, max: 10 });
  const plazo = numero(d.plazo, 'plazo', { min: 1, max: 480, entero: true });
  const desg = numero(d.desgravamen ?? 0, 'desgravamen', { max: 0.05 });
  const segBien = numero(d.seguroBien ?? 0, 'seguro del bien', { max: 1e6 });
  const comision = numero(d.comision ?? 0, 'comisión', { max: 1e6 });
  const gastosIni = numero(d.gastosIniciales ?? 0, 'gastos iniciales', { max: monto * 0.99 });
  const membresia = numero(d.membresia ?? 0, 'membresía', { max: 1e5 });

  const tem = teaATem(tea);
  const base = cuotaFrancesa(monto, tem, plazo);
  const filas = [];
  let saldo = monto;
  const tot = { interes: 0, desgravamen: 0, seguroBien: 0, comisiones: 0, membresia: 0, pagos: 0, itf: 0 };

  for (let k = 1; k <= plazo; k++) {
    const interes = saldo * tem;
    const amort = k === plazo ? saldo : base - interes;
    const seguroD = saldo * desg;
    const memb = membresia > 0 && k % 12 === 0 ? membresia : 0;
    const pago = amort + interes + seguroD + segBien + comision + memb;
    const itf = pago * ITF_TASA;
    filas.push({ n: k, saldoInicial: saldo, amortizacion: amort, interes, desgravamen: seguroD, seguroBien: segBien, comision, membresia: memb, pago, itf });
    tot.interes += interes; tot.desgravamen += seguroD; tot.seguroBien += segBien;
    tot.comisiones += comision; tot.membresia += memb; tot.pagos += pago; tot.itf += itf;
    saldo -= amort;
  }

  const recibido = monto - gastosIni;
  const tasaPeriodo = tasaInterna(recibido, filas.map((f) => f.pago));
  const tcea = anualizar(tasaPeriodo, 12);
  const costoTotal = tot.pagos + gastosIni; // lo que sale de tu bolsillo (sin el ITF)
  return {
    entrada: { monto, tea, plazo, desgravamen: desg, seguroBien: segBien, comision, gastosIniciales: gastosIni, membresia },
    tem, cuotaBase: base, cuotaPromedio: tot.pagos / plazo, cuotaPrimera: filas[0].pago,
    tcea, totales: tot, gastosIniciales: gastosIni, costoTotal,
    costoDelCredito: costoTotal - monto, // todo lo que pagas por encima de lo que te prestaron
    filas,
  };
}

/** Formato de soles para Perú: S/ 1,234.56 */
export function soles(x) {
  return 'S/ ' + Number(x).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Porcentaje con 2 decimales: 0.2345 → "23.45 %" */
export function pct(x, dec = 2) {
  return (x * 100).toLocaleString('es-PE', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + ' %';
}

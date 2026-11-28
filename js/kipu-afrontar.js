// KipuGo · «¿Puedo con este crédito?»: motor para analizar un préstamo o una compra con los ingresos y gastos reales.
// Librería pura: sin IA, sin red, sin guardar nada y sin datos personales dentro. Recibe números y devuelve números.
// La usa la consola de FlexGo (sistema financiero del Dueño) y, más adelante, los clientes de Logrin.
// Los cálculos los hace este código; una IA solo puede explicar el resultado, nunca cambiar las cifras.
// Es una PROYECCIÓN para planear, no una asesoría financiera ni una aprobación de crédito.
//
// Contrato (versión 1): import { analizarCompromiso, VERSION } from 'https://kipugo.flexgogroup.com/js/kipu-afrontar.js';
import { simular } from './kipu-calculo.js';

export const VERSION = '1.1.0'; // 1.1: ingresos y gastos por mes (arreglos) y varias deudas con su plazo
export const AVISO = 'Es una proyección para planear con tus propios números. No es asesoría financiera ni una aprobación de crédito.';

// Referencias de uso común para la carga de deudas sobre el ingreso neto del mes (no son una norma de la SBS).
export const SEMAFORO = { verde: 0.30, amarillo: 0.40 };

function num(v, nombre, { min = 0, max = 1e9 } = {}) {
  const x = Number(v ?? 0);
  if (!Number.isFinite(x) || x < min || x > max) throw new RangeError(`Dato no válido: ${nombre}`);
  return x;
}

const color = (carga) => carga <= SEMAFORO.verde ? 'verde' : carga <= SEMAFORO.amarillo ? 'amarillo' : 'rojo';

// Un número fijo o un arreglo de montos por mes (p. ej. 12 meses del libro real). Se repite si el plazo es más largo.
function serie(v, nombre) {
  const a = Array.isArray(v) ? v : [v ?? 0];
  if (!a.length || a.length > 120) throw new RangeError(`Dato no válido: ${nombre}`);
  return a.map((x, i) => num(x, `${nombre} (mes ${i + 1})`));
}
const enMes = (a, m) => a[(m - 1) % a.length];
const promedio = (a) => a.reduce((s, x) => s + x, 0) / a.length;

/**
 * Analiza si un crédito (o una compra en cuotas) entra en el bolsillo.
 * @param {object} d
 * @param {number|number[]} d.ingresosMes  Ingreso neto del mes (S/): un promedio o un arreglo por mes (máx. 120).
 * @param {number|number[]} d.gastosMes    Gastos fijos y del hogar o negocio (S/), sin las deudas: promedio o arreglo por mes.
 * @param {number} [d.deudasMes]   Cuotas de otras deudas que ya pagas al mes y que siguen todo el plazo (S/).
 * @param {{nombre?:string, cuota:number, meses:number, saldo?:number}[]} [d.deudas]  Deudas una por una: cuota mensual y meses que le faltan.
 * @param {number} [d.ahorro]      Ahorro disponible hoy (S/).
 * @param {object} d.credito       Lo mismo que recibe simular(): { monto, tea, plazo, desgravamen?, seguroBien?, comision?, gastosIniciales?, membresia? }.
 * @param {number} [d.precioContado] Precio al contado de lo que se compra, para comparar (S/).
 * @param {number} [d.meses]       Meses a proyectar el flujo (por defecto el plazo, máx. 120).
 * @returns {object} Solo números y textos fijos. Ningún dato personal sale de aquí.
 */
export function analizarCompromiso(d) {
  const ingS = serie(d.ingresosMes, 'ingresos del mes');
  const gasS = serie(d.gastosMes, 'gastos del mes');
  const ingresos = promedio(ingS), gastos = promedio(gasS);
  if (!(ingresos > 0)) throw new RangeError('Dato no válido: ingresos del mes');
  const fija = num(d.deudasMes, 'otras deudas del mes');
  const lista = (Array.isArray(d.deudas) ? d.deudas : []).map((x, i) => ({
    nombre: String(x?.nombre ?? `Deuda ${i + 1}`).slice(0, 60),
    cuota: num(x?.cuota, `cuota de la deuda ${i + 1}`),
    meses: Math.round(num(x?.meses, `meses de la deuda ${i + 1}`, { max: 480 })),
    saldo: x?.saldo == null ? null : num(x.saldo, `saldo de la deuda ${i + 1}`),
  }));
  if (lista.length > 50) throw new RangeError('Dato no válido: demasiadas deudas');
  const deudaEn = (m) => fija + lista.reduce((s, x) => s + (m <= x.meses ? x.cuota : 0), 0);
  const deudas = deudaEn(1);
  const ahorro = num(d.ahorro, 'ahorro');
  const contado = d.precioContado == null ? null : num(d.precioContado, 'precio al contado', { min: 1 });

  const s = simular(d.credito);
  const cuota = s.cuotaPromedio, cuotaMax = Math.max(...s.filas.map((f) => f.pago));
  const libreAntes = ingresos - gastos - deudas;
  const libreDespues = libreAntes - cuota;
  const carga = (deudas + cuota) / ingresos;

  // Flujo mes a mes: cuánto queda y cómo va el ahorro con los montos de cada mes.
  const meses = Math.min(Math.max(1, Math.round(num(d.meses ?? s.entrada.plazo, 'meses', { min: 1, max: 480 }))), 120);
  let caja = ahorro, cargaPeor = 0, mesPeor = 1;
  const flujo = [];
  for (let m = 1; m <= meses; m++) {
    const pago = s.filas[m - 1]?.pago ?? 0;
    const ing = enMes(ingS, m), gas = enMes(gasS, m), deu = deudaEn(m);
    const queda = ing - gas - deu - pago;
    caja += queda;
    const c = ing > 0 ? (deu + pago) / ing : Infinity;
    if (c > cargaPeor) { cargaPeor = c; mesPeor = m; }
    flujo.push({ mes: m, ingresos: ing, gastos: gas + deu, deudas: deu, cuota: pago, queda, ahorroAcumulado: caja });
  }
  const primerMesEnRojo = flujo.find((f) => f.ahorroAcumulado < 0)?.mes ?? null;
  const mesesConFaltante = flujo.filter((f) => f.queda < 0).length;

  // «¿Qué pasa si…?»: el mismo crédito con menos ingresos o más gastos (sobre el promedio).
  const escenario = (nombre, fi, fg) => {
    const i = ingresos * fi, g = gastos * fg;
    const c = (deudas + cuota) / i;
    return { nombre, ingresosMes: i, gastosMes: g, quedaMes: i - g - deudas - cuota, carga: c, semaforo: color(c) };
  };
  const escenarios = [
    escenario('Como hoy', 1, 1),
    escenario('Ingresos 10 % menos', 0.9, 1),
    escenario('Ingresos 20 % menos', 0.8, 1),
    escenario('Gastos 10 % más', 1, 1.1),
  ];

  // Colchón: meses que el ahorro cubre la cuota si un mes no entra nada.
  const mesesColchon = cuota > 0 ? ahorro / cuota : null;
  // Cuota máxima recomendable para quedar en verde con lo que ya debe.
  const cuotaMaxVerde = Math.max(0, ingresos * SEMAFORO.verde - deudas);

  const comparacion = contado == null ? null : {
    precioContado: contado,
    pagasEnTotal: s.costoTotal,
    pagasDeMas: s.costoTotal - contado,
    alcanzaElAhorro: ahorro >= contado,
    mesesAhorrandoParaContado: libreAntes > 0 ? Math.max(0, Math.ceil((contado - ahorro) / libreAntes)) : null,
  };

  const semaforo = libreDespues < 0 ? 'rojo' : color(carga);
  return {
    version: VERSION, aviso: AVISO,
    credito: { monto: s.entrada.monto, plazo: s.entrada.plazo, tea: s.entrada.tea, tcea: s.tcea, cuota, cuotaPrimera: s.cuotaPrimera, cuotaMax, costoTotal: s.costoTotal, costoDelCredito: s.costoDelCredito, totales: s.totales },
    mes: { ingresos, gastos, deudas, libreAntes, libreDespues },
    deudas: {
      lista, fijaMes: fija, cuotasHoy: deudas,
      saldoTotal: lista.some((x) => x.saldo != null) ? lista.reduce((a, x) => a + (x.saldo ?? 0), 0) : null,
      mesLibreDeDeudas: fija > 0 ? null : lista.reduce((a, x) => Math.max(a, x.meses), 0) + (lista.length ? 1 : 0) || null,
    },
    carga, semaforo, cuotaMaxVerde, mesesColchon, primerMesEnRojo,
    cargaPeorMes: { carga: cargaPeor, mes: mesPeor, semaforo: color(cargaPeor) }, mesesConFaltante,
    escenarios, comparacion, flujo,
    cronograma: s.filas,
  };
}

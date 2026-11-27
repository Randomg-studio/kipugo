// KipuGo · «Plan de mi empresa»: motor de cálculo (sin IA, sin red). Todo en soles, por mes.
// Datos tributarios verificados el 27-nov-2026 en emprender.sunat.gob.pe, renta.sunat.gob.pe y sunat.gob.pe/indicestasas:
//  · UIT 2026 = S/ 5,500 (D.S. N.° 301-2025-EF).  · IGV 18 % (16 % IGV + 2 % IPM).
//  · Nuevo RUS: cuota S/ 20 (hasta S/ 5,000 al mes) o S/ 50 (hasta S/ 8,000); tope S/ 96,000 al año. No cobra IGV aparte.
//  · RER: 1.5 % de los ingresos netos mensuales + IGV; tope S/ 525,000 al año.
//  · Régimen MYPE Tributario: renta anual 10 % hasta 15 UIT y 29.5 % sobre el exceso (los pagos a cuenta del 1 % se descuentan al final); tope 1,700 UIT.
//  · Régimen General: 29.5 % de la renta neta anual.

export const UIT = 5500;
export const IGV = 0.18;
export const REGIMENES = {
  nrus: { nombre: 'Nuevo RUS', conIgv: false, topeAnual: 96000 },
  rer: { nombre: 'Régimen Especial (RER)', conIgv: true, topeAnual: 525000 },
  rmt: { nombre: 'Régimen MYPE Tributario', conIgv: true, topeAnual: 1700 * UIT },
  rg: { nombre: 'Régimen General', conIgv: true, topeAnual: Infinity },
};

/** Impuesto a la renta (o cuota) del mes, según el régimen. ventasNetas y utilidad son mensuales, sin IGV. */
export function impuestoMes(regimen, ventasNetas, utilidad) {
  switch (regimen) {
    case 'nrus': return ventasNetas <= 0 ? 0 : ventasNetas <= 5000 ? 20 : 50;
    case 'rer': return 0.015 * Math.max(0, ventasNetas);
    case 'rmt': {
      const anual = utilidad * 12;
      if (anual <= 0) return 0;
      const tramo = 15 * UIT;
      return (0.10 * Math.min(anual, tramo) + 0.295 * Math.max(0, anual - tramo)) / 12;
    }
    case 'rg': return 0.295 * Math.max(0, utilidad);
    default: throw new RangeError('Régimen no válido');
  }
}

function num(v, nombre, { min = 0, max = 1e10 } = {}) {
  const x = Number(v);
  if (!Number.isFinite(x) || x < min || x > max) throw new RangeError(`Dato no válido: ${nombre}`);
  return x;
}

/** Normaliza los datos y aplica los ajustes de «¿qué pasa si?» (en %: +10 = 10 % más). */
export function preparar(d, ajuste = {}) {
  const regimen = d.regimen in REGIMENES ? d.regimen : (() => { throw new RangeError('Régimen no válido'); })();
  const r = REGIMENES[regimen];
  const kP = 1 + (ajuste.precio ?? 0) / 100, kV = 1 + (ajuste.ventas ?? 0) / 100, kC = 1 + (ajuste.costos ?? 0) / 100;
  const precio = num(d.precio, 'precio', { min: 0.01 }) * kP;            // lo que paga el cliente
  const costoVar = num(d.costoVariable, 'costo por venta') * kC;          // lo que te cuesta cada venta
  const fijos = (num(d.costosFijos, 'gastos fijos') + num(d.sueldoDueno ?? 0, 'sueldo del dueño')) * kC;
  const divP = r.conIgv && d.preciosConIgv !== false ? 1 + IGV : 1;
  const divC = r.conIgv && d.comprasConFactura !== false ? 1 + IGV : 1;
  return {
    regimen, precio, precioNeto: precio / divP, costoVarNeto: costoVar / divC, fijos,
    ventasDia: num(d.ventasDia ?? 0, 'ventas al día') * kV,
    dias: num(d.diasMes ?? 26, 'días de atención', { min: 1, max: 31 }),
    puntos: Math.max(1, Math.round(num(d.puntos ?? 1, 'puntos de venta', { min: 1, max: 500 }))),
    inversion: num(d.inversion ?? 0, 'inversión'), capitalTrabajo: num(d.capitalTrabajo ?? 0, 'capital de trabajo'),
    meta: num(d.metaGanancia ?? 0, 'meta de ganancia'),
    tasaAnual: num(d.tasaAnual ?? 0.12, 'tasa', { max: 5 }),
    horizonte: Math.round(num(d.horizonte ?? 36, 'horizonte', { min: 1, max: 120 })),
    rampa: Math.round(num(d.rampa ?? 0, 'meses para llegar', { max: 60 })),
  };
}

/** Resultado de un mes vendiendo q unidades. */
export function mes(p, q) {
  const ventasNetas = q * p.precioNeto;
  const antes = ventasNetas - q * p.costoVarNeto - p.fijos;
  const impuesto = impuestoMes(p.regimen, ventasNetas, antes);
  return { q, ventas: q * p.precio, ventasNetas, utilidadAntes: antes, impuesto, ganancia: antes - impuesto };
}

/** Unidades al mes para lograr una ganancia neta objetivo (bisección; la ganancia sube con q). null si no se puede. */
export function unidadesPara(p, objetivo) {
  if (p.precioNeto <= p.costoVarNeto) return null;
  const g = (q) => mes(p, q).ganancia - objetivo;
  let bajo = 0, alto = 1;
  while (g(alto) < 0) { alto *= 2; if (alto > 1e12) return null; }
  if (g(0) >= 0) return 0;
  for (let i = 0; i < 200; i++) { const m = (bajo + alto) / 2; if (g(m) < 0) bajo = m; else alto = m; }
  return alto;
}

const vp = (flujos, r) => flujos.reduce((s, f, t) => s + f / Math.pow(1 + r, t), 0);

/** TIR por periodo (bisección). null si no cambia de signo. */
export function tir(flujos) {
  let bajo = -0.99, alto = 1;
  const f = (r) => vp(flujos, r);
  while (f(alto) > 0 && alto < 1e3) alto *= 2;
  if (f(bajo) * f(alto) > 0) return null;
  for (let i = 0; i < 300; i++) { const m = (bajo + alto) / 2; if (f(bajo) * f(m) <= 0) alto = m; else bajo = m; }
  return (bajo + alto) / 2;
}

/** Proyección mes a mes con las ventas al día dadas (y la rampa de arranque), payback, VAN y TIR. */
export function proyectar(p) {
  const qObjetivo = p.ventasDia * p.dias;
  const meses = [];
  const inicial = p.inversion + p.capitalTrabajo;
  let acum = -inicial, payback = null;
  for (let t = 1; t <= p.horizonte; t++) {
    const factor = p.rampa > 0 ? Math.min(1, t / p.rampa) : 1;
    const m = mes(p, qObjetivo * factor);
    acum += m.ganancia;
    if (payback === null && acum >= 0 && inicial > 0) payback = t;
    meses.push({ t, ...m, acumulado: acum });
  }
  const flujos = [-inicial, ...meses.map((m) => m.ganancia)];
  flujos[flujos.length - 1] += p.capitalTrabajo; // al final recuperas el capital de trabajo
  const rMes = Math.pow(1 + p.tasaAnual, 1 / 12) - 1;
  const t = inicial > 0 ? tir(flujos) : null;
  return {
    meses, payback, estable: mes(p, qObjetivo),
    van: vp(flujos, rMes),
    tirMensual: t, tirAnual: t === null ? null : Math.pow(1 + t, 12) - 1,
  };
}

/** Análisis completo con tres escenarios y las palancas que más mueven la ganancia. */
export function analizar(d, ajuste = {}) {
  const p = preparar(d, ajuste);
  if (p.precioNeto <= p.costoVarNeto) return { p, error: 'precio' };
  const porQ = (q) => q === null ? null : {
    unidadesMes: q, unidadesDia: q / p.dias, unidadesDiaPunto: q / p.dias / p.puntos,
    ventasMes: q * p.precio, ventasDia: (q * p.precio) / p.dias, ventasDiaPunto: (q * p.precio) / p.dias / p.puntos,
  };
  const equilibrio = porQ(unidadesPara(p, 0));
  const meta = p.meta > 0 ? porQ(unidadesPara(p, p.meta)) : null;
  const esc = (k) => proyectar({ ...p, ventasDia: p.ventasDia * k });
  const escenarios = { pesimista: esc(0.8), base: esc(1), optimista: esc(1.2) };
  const base = escenarios.base.estable.ganancia;
  const prueba = (aj) => proyectar(preparar(d, { precio: (ajuste.precio ?? 0) + (aj.precio ?? 0), ventas: (ajuste.ventas ?? 0) + (aj.ventas ?? 0), costos: ajuste.costos ?? 0 })).estable.ganancia;
  const pFijos = { ...p, fijos: p.fijos * 0.95 }, pVar = { ...p, costoVarNeto: p.costoVarNeto * 0.95 };
  const palancas = [
    { nombre: 'Subir el precio 5 %', delta: prueba({ precio: 5 }) - base },
    { nombre: 'Vender 5 % más', delta: prueba({ ventas: 5 }) - base },
    { nombre: 'Bajar 5 % el costo de cada venta', delta: proyectar(pVar).estable.ganancia - base },
    { nombre: 'Bajar 5 % los gastos fijos', delta: proyectar(pFijos).estable.ganancia - base },
  ].sort((a, b) => b.delta - a.delta);
  const ventasAnuales = escenarios.base.estable.ventasNetas * 12;
  const tope = REGIMENES[p.regimen].topeAnual;
  return { p, equilibrio, meta, escenarios, palancas, ventasAnuales, superaTope: ventasAnuales > tope, tope };
}

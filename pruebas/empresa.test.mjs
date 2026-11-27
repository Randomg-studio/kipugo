// Pruebas de «Plan de mi empresa». Correr: node --test pruebas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { impuestoMes, preparar, mes, unidadesPara, proyectar, tir, analizar, UIT } from '../js/kipu-empresa.js';

const cerca = (a, b, tol = 1e-4) => assert.ok(Math.abs(a - b) < tol, `${a} ≠ ${b}`);
const base = { regimen: 'rg', precio: 10, costoVariable: 6, costosFijos: 2000, preciosConIgv: false, comprasConFactura: false, ventasDia: 30, diasMes: 25, puntos: 1 };

test('UIT 2026 verificada = 5500', () => assert.equal(UIT, 5500));

test('Nuevo RUS: S/ 20 hasta 5,000 al mes y S/ 50 hasta 8,000', () => {
  assert.equal(impuestoMes('nrus', 4000, 0), 20);
  assert.equal(impuestoMes('nrus', 5000, 0), 20);
  assert.equal(impuestoMes('nrus', 6000, 0), 50);
});

test('RER: 1.5 % de las ventas netas, aunque haya pérdida', () => {
  cerca(impuestoMes('rer', 10000, -500), 150);
});

test('Régimen MYPE: 10 % hasta 15 UIT al año y 29.5 % el exceso', () => {
  // utilidad 10,000/mes → 120,000/año; 15 UIT = 82,500 → 8,250 + 0.295 × 37,500 = 19,312.5 al año
  cerca(impuestoMes('rmt', 0, 10000), (8250 + 0.295 * 37500) / 12);
  assert.equal(impuestoMes('rmt', 0, -100), 0);
});

test('Régimen General: 29.5 % de la utilidad', () => {
  cerca(impuestoMes('rg', 0, 1000), 295);
  assert.equal(impuestoMes('rg', 0, -1000), 0);
});

test('punto de equilibrio = gastos fijos / margen por unidad', () => {
  cerca(unidadesPara(preparar(base), 0), 500, 1e-6); // 2000 / (10 − 6)
});

test('meta de ganancia neta en Régimen General', () => {
  const q = unidadesPara(preparar(base), 1000);
  cerca(q, (2000 + 1000 / 0.705) / 4, 1e-6);
  cerca(mes(preparar(base), q).ganancia, 1000, 1e-6);
});

test('equilibrio en RER descuenta el 1.5 % de las ventas', () => {
  cerca(unidadesPara(preparar({ ...base, regimen: 'rer' }), 0), 2000 / (4 - 0.15), 1e-6);
});

test('el IGV se saca del precio y de las compras con factura', () => {
  const p = preparar({ ...base, precio: 11.8, costoVariable: 7.08, preciosConIgv: true, comprasConFactura: true });
  cerca(p.precioNeto, 10, 1e-9); cerca(p.costoVarNeto, 6, 1e-9);
  cerca(unidadesPara(p, 0), 500, 1e-6);
});

test('el sueldo del dueño cuenta como gasto fijo', () => {
  cerca(unidadesPara(preparar({ ...base, sueldoDueno: 1000 }), 0), 750, 1e-6);
});

test('recuperación de la inversión: primer mes con acumulado ≥ 0', () => {
  const p = preparar({ ...base, inversion: 10000, horizonte: 60 });
  const r = proyectar(p);
  const g = r.estable.ganancia;
  assert.equal(r.payback, Math.ceil(10000 / g));
});

test('la rampa de arranque reparte la venta en los primeros meses', () => {
  const r = proyectar(preparar({ ...base, rampa: 3 }));
  cerca(r.meses[0].q, 750 / 3, 1e-9); cerca(r.meses[2].q, 750, 1e-9); cerca(r.meses[5].q, 750, 1e-9);
});

test('con tasa 0, el VAN es la suma de los flujos; y la TIR anula el VAN', () => {
  const p = preparar({ ...base, inversion: 5000, capitalTrabajo: 1000, tasaAnual: 0, horizonte: 24 });
  const r = proyectar(p);
  const suma = -6000 + r.meses.reduce((s, m) => s + m.ganancia, 0) + 1000;
  cerca(r.van, suma, 1e-6);
  const flujos = [-6000, ...r.meses.map((m) => m.ganancia)]; flujos[24] += 1000;
  const i = tir(flujos);
  cerca(flujos.reduce((s, f, t) => s + f / Math.pow(1 + i, t), 0), 0, 1e-6);
});

test('vender por debajo del costo se avisa como error', () => {
  assert.equal(analizar({ ...base, costoVariable: 12 }).error, 'precio');
});

test('escenarios: el optimista gana más que el base y el base más que el pesimista', () => {
  const a = analizar({ ...base, inversion: 3000 });
  assert.ok(a.escenarios.optimista.estable.ganancia > a.escenarios.base.estable.ganancia);
  assert.ok(a.escenarios.base.estable.ganancia > a.escenarios.pesimista.estable.ganancia);
});

test('las palancas salen ordenadas de mayor a menor efecto', () => {
  const a = analizar(base);
  for (let i = 1; i < a.palancas.length; i++) assert.ok(a.palancas[i - 1].delta >= a.palancas[i].delta);
});

test('avisa si las ventas superan el tope del régimen', () => {
  assert.equal(analizar({ ...base, regimen: 'nrus', ventasDia: 400 }).superaTope, true);
  assert.equal(analizar({ ...base, regimen: 'nrus', ventasDia: 10 }).superaTope, false);
});

test('«¿qué pasa si?» subir el precio 10 % baja el punto de equilibrio', () => {
  const a = analizar(base), b = analizar(base, { precio: 10 });
  assert.ok(b.equilibrio.unidadesMes < a.equilibrio.unidadesMes);
});

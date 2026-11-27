// Pruebas del motor de KipuGo. Correr: node --test "web/pruebas/"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teaATem, anualizar, cuotaFrancesa, tasaInterna, simular } from '../js/kipu-calculo.js';

const cerca = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} ≠ ${b}`);

test('TEA ↔ TEM: ida y vuelta', () => {
  cerca(anualizar(teaATem(0.2)), 0.2, 1e-12);
  cerca(teaATem(0.2), 0.015309470499731193, 1e-12);
});

test('cuota francesa sin interés = capital / n', () => {
  cerca(cuotaFrancesa(1200, 0, 12), 100);
});

test('cuota francesa conocida: 10 000 a TEM 1 % en 12 cuotas', () => {
  // Valor de tabla financiera: 888.49 (10 000 × 0.01 / (1 − 1.01^−12))
  cerca(cuotaFrancesa(10000, 0.01, 12), 888.4878867834166, 1e-9);
});

test('sin seguros ni comisiones, la TCEA es igual a la TEA', () => {
  for (const tea of [0.1, 0.2, 0.45, 0.9]) {
    const r = simular({ monto: 15000, tea, plazo: 24 });
    cerca(r.tcea, tea, 1e-7);
  }
});

test('el cronograma devuelve todo el capital y deja saldo 0', () => {
  const r = simular({ monto: 40000, tea: 0.14, plazo: 60, desgravamen: 0.0004 });
  const amort = r.filas.reduce((s, f) => s + f.amortizacion, 0);
  cerca(amort, 40000, 1e-6);
  const ult = r.filas.at(-1);
  cerca(ult.saldoInicial - ult.amortizacion, 0, 1e-6);
});

test('seguros, comisiones y gastos iniciales suben la TCEA por encima de la TEA', () => {
  const base = simular({ monto: 20000, tea: 0.25, plazo: 36 });
  const conSeg = simular({ monto: 20000, tea: 0.25, plazo: 36, desgravamen: 0.0007 });
  const conCom = simular({ monto: 20000, tea: 0.25, plazo: 36, comision: 10 });
  const conGastos = simular({ monto: 20000, tea: 0.25, plazo: 36, gastosIniciales: 300 });
  assert.ok(conSeg.tcea > base.tcea);
  assert.ok(conCom.tcea > base.tcea);
  assert.ok(conGastos.tcea > base.tcea);
});

test('la membresía de tarjeta va solo en las cuotas 12, 24…', () => {
  const r = simular({ monto: 3000, tea: 0.6, plazo: 24, membresia: 120 });
  assert.equal(r.filas[11].membresia, 120);
  assert.equal(r.filas[23].membresia, 120);
  assert.equal(r.filas[0].membresia, 0);
  cerca(r.totales.membresia, 240);
});

test('la tasa interna reconstruye el valor presente', () => {
  const pagos = [500, 500, 500, 500];
  const i = tasaInterna(1800, pagos);
  const vp = pagos.reduce((s, p, k) => s + p / Math.pow(1 + i, k + 1), 0);
  cerca(vp, 1800, 1e-6);
});

test('el costo del crédito = todo lo pagado − lo prestado', () => {
  const r = simular({ monto: 10000, tea: 0.3, plazo: 12, gastosIniciales: 100, comision: 5 });
  cerca(r.costoDelCredito, r.totales.pagos + 100 - 10000, 1e-6);
});

test('rechaza datos imposibles', () => {
  assert.throws(() => simular({ monto: 0, tea: 0.2, plazo: 12 }), RangeError);
  assert.throws(() => simular({ monto: 1000, tea: 0.2, plazo: 2.5 }), RangeError);
  assert.throws(() => simular({ monto: 1000, tea: -1, plazo: 12 }), RangeError);
});

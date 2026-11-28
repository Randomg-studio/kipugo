import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analizarCompromiso, SEMAFORO } from '../js/kipu-afrontar.js';
import { simular } from '../js/kipu-calculo.js';

const base = { ingresosMes: 6000, gastosMes: 3000, deudasMes: 0, ahorro: 2000, credito: { monto: 16000, tea: 0.35, plazo: 24 } };

test('la cuota coincide con el simulador y el semáforo sale de la carga', () => {
  const r = analizarCompromiso(base);
  const s = simular(base.credito);
  assert.ok(Math.abs(r.credito.cuota - s.cuotaPromedio) < 1e-9);
  assert.ok(Math.abs(r.carga - s.cuotaPromedio / 6000) < 1e-12);
  assert.equal(r.semaforo, r.carga <= SEMAFORO.verde ? 'verde' : r.carga <= SEMAFORO.amarillo ? 'amarillo' : 'rojo');
  assert.equal(r.flujo.length, 24);
  assert.ok(Math.abs(r.mes.libreDespues - (3000 - r.credito.cuota)) < 1e-9);
});

test('si la cuota no entra, el semáforo es rojo y marca el mes en que se acaba el ahorro', () => {
  const r = analizarCompromiso({ ...base, gastosMes: 5800 });
  assert.equal(r.semaforo, 'rojo');
  assert.ok(r.mes.libreDespues < 0);
  assert.ok(r.primerMesEnRojo >= 1);
});

test('compara con el precio al contado y los escenarios bajan lo que queda', () => {
  const r = analizarCompromiso({ ...base, precioContado: 16000 });
  assert.ok(r.comparacion.pagasDeMas > 0);
  assert.equal(r.comparacion.alcanzaElAhorro, false);
  assert.equal(r.comparacion.mesesAhorrandoParaContado, Math.ceil(14000 / 3000));
  assert.ok(r.escenarios[2].quedaMes < r.escenarios[0].quedaMes);
});

test('rechaza datos no válidos', () => {
  assert.throws(() => analizarCompromiso({ ...base, ingresosMes: 0 }), RangeError);
  assert.throws(() => analizarCompromiso({ ...base, gastosMes: 'abc' }), RangeError);
});

test('1.1: ingresos por mes y varias deudas con su plazo', () => {
  const ing = [6000, 6000, 6000, 6000, 6000, 6000, 6000, 6000, 6000, 6000, 6000, 2000]; // diciembre flojo
  const r = analizarCompromiso({ ...base, ingresosMes: ing, deudas: [{ nombre: 'Tarjeta', cuota: 300, meses: 6, saldo: 1700 }, { cuota: 200, meses: 30 }] });
  assert.equal(r.version, '1.1.0');
  assert.equal(r.mes.deudas, 500);
  assert.equal(r.flujo[5].deudas, 500);
  assert.equal(r.flujo[6].deudas, 200);           // la tarjeta terminó en el mes 6
  assert.equal(r.cargaPeorMes.mes % 12, 0);       // el mes de menos ingresos (diciembre) es el más pesado
  assert.ok(r.mesesConFaltante >= 1);
  assert.equal(r.deudas.mesLibreDeDeudas, 31);
  assert.equal(r.deudas.saldoTotal, 1700);
  assert.ok(Math.abs(r.mes.ingresos - ing.reduce((a, b) => a + b) / 12) < 1e-9);
});

test('1.1: lo de 1.0 sigue igual', () => {
  const r = analizarCompromiso(base);
  assert.equal(r.flujo[0].ingresos, 6000);
  assert.equal(r.deudas.cuotasHoy, 0);
  assert.throws(() => analizarCompromiso({ ...base, ingresosMes: [0, 0] }), RangeError);
});

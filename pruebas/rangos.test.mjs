// Pruebas de los rangos anónimos. Correr: node --test pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../js/kipu-rangos.js';

test('los tramos de monto agrupan y nunca devuelven el monto', () => {
  assert.equal(R.rangoMontoCredito(800), 'hasta-1k');
  assert.equal(R.rangoMontoCredito(15000), '10k-20k');
  assert.equal(R.rangoMontoCredito(20000), '10k-20k');
  assert.equal(R.rangoMontoCredito(20001), '20k-50k');
  assert.equal(R.rangoMontoCredito(1e7), 'mas-300k');
});
test('plazo, TEA, inversión, ventas, puntos y recuperación', () => {
  assert.equal(R.rangoPlazo(24), '13-24'); assert.equal(R.rangoPlazo(240), 'mas-120');
  assert.equal(R.rangoTea(30), '20-40'); assert.equal(R.rangoTea(9), 'hasta-10');
  assert.equal(R.rangoInversion(0), 'cero'); assert.equal(R.rangoInversion(30000), '20k-50k');
  assert.equal(R.rangoVentasMes(60000), '30k-100k');
  assert.equal(R.rangoPuntos(1), '1'); assert.equal(R.rangoPuntos(3), '2-3'); assert.equal(R.rangoPuntos(50), 'mas-10');
  assert.equal(R.rangoPayback(15, true), '13-24'); assert.equal(R.rangoPayback(null, true), 'mas-36'); assert.equal(R.rangoPayback(5, false), 'sin-inversion');
});
test('todo lo que mide la página existe en el catálogo de la base', () => {
  const sql = readFileSync(new URL('../../base de datos/1-metricas-y-valoraciones.sql', import.meta.url), 'utf8');
  const nombres = ['hasta-1k','1k-5k','5k-10k','10k-20k','20k-50k','50k-100k','100k-300k','mas-300k','hasta-12','13-24','25-60','61-120','mas-120','hasta-10','10-20','20-40','40-80','mas-80','cero','hasta-5k','10k-30k','30k-100k','100k-500k','mas-500k','2-3','4-10','mas-10','25-36','mas-36','sin-inversion'];
  for (const n of nombres) assert.ok(sql.includes(`'${n}'`), `falta ${n} en el catálogo`);
  const html = readFileSync(new URL('../empresa.html', import.meta.url), 'utf8');
  for (const [, v] of html.matchAll(/<option value="([a-z]+)">/g)) assert.ok(sql.includes(`'${v}'`), `falta el rubro o régimen ${v}`);
});

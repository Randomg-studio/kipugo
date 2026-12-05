// Pruebas de las calculadoras personales y de las respuestas nuevas del chat (5-dic-2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fechasTarjeta, usoLinea, planDeudas, compararPlanes, presupuesto } from '../js/kipu-personal.js';
import { responder, intencion, extraerDeudas } from '../js/kipu-chat.js';

const hoy = new Date(2026, 11, 5);
const pide = (q, mem = null) => responder(q, mem, hoy);

test('fecha de corte: días hasta pagar y mejor día para comprar', () => {
  const f = fechasTarjeta({ corte: 15, pago: 10, hoy });
  assert.equal(f.dias, 36);
  assert.equal(f.mejorDia.toDateString(), new Date(2026, 11, 16).toDateString());
  assert.equal(f.diasMejorDia, 56);
  assert.throws(() => fechasTarjeta({ corte: 10, pago: 10, hoy }));
  assert.throws(() => fechasTarjeta({ corte: 32, pago: 10, hoy }));
});

test('uso de la línea', () => {
  const u = usoLinea({ linea: 5000, deuda: 2000 });
  assert.equal(u.uso, 0.4); assert.equal(u.nivel, 'alto'); assert.equal(u.disponible, 3000);
  assert.equal(usoLinea({ linea: 5000, deuda: 400 }).nivel, 'bajo');
  assert.equal(usoLinea({ linea: 5000, deuda: 1500 }).nivel, 'medio');
});

test('plan de deudas: avalancha nunca paga más intereses que bola de nieve', () => {
  const deudas = [{ nombre: 'A', saldo: 1000, tea: 0.2, minimo: 50 }, { nombre: 'B', saldo: 4000, tea: 0.8, minimo: 150 }];
  const c = compararPlanes({ deudas, extra: 100 });
  assert.ok(c.avalancha.posible && c.bola.posible);
  assert.ok(c.avalancha.intereses <= c.bola.intereses + 1e-6);
  assert.equal(c.avalancha.orden[0].nombre, 'B');
  assert.equal(c.bola.orden[0].nombre, 'A');
  assert.equal(planDeudas({ deudas: [{ saldo: 10000, tea: 1, minimo: 10 }] }).posible, false); // los intereses le ganan al pago
});

test('presupuesto 50-30-20', () => {
  const p = presupuesto({ ingreso: 3000 });
  assert.equal(p.ahorro, 600); assert.equal(p.necesidades, 1500); assert.equal(p.gustos, 900); assert.equal(p.inicio5, 150);
});

test('el chat reconoce las preguntas nuevas', () => {
  const casos = {
    'corte el 15 y pago el 10': 'corte', '¿cuál es mi fecha de corte?': 'corte',
    'mi línea es 5000 y debo 2000': 'linea', '¿cómo salgo de mis deudas?': 'deudas',
    'gano 3000 al mes, ¿cuánto debo ahorrar?': 'ahorro', '¿mis ahorros están seguros?': 'ahorro',
    'me robaron la tarjeta y hay cargos que no hice': 'fraude', '¿conviene sacar efectivo con la tarjeta de crédito?': 'efectivo',
    'quiero prestar plata a interés': 'prestamista', '¿una acción de 500 es cara?': 'accion',
    'crédito mivivienda con mi pareja': 'vivienda', 'vivo en México': 'pais',
  };
  for (const [q, i] of Object.entries(casos)) assert.equal(intencion(q), i, q);
});

test('corte y línea dan las cifras correctas, también en dos pasos', () => {
  assert.ok(pide('corte el 15 y pago el 10').respuesta.conclusion.includes('36 días'));
  const a = pide('¿cuál es mi fecha de corte?');
  assert.ok(pide('15 y 10', a.memoria).respuesta.conclusion.includes('56 días'));
  assert.ok(pide('mi línea es 5000 y debo 2000').respuesta.conclusion.includes('40 %'));
  const b = pide('¿cuánto uso de mi línea?');
  assert.ok(pide('5000 y 2000', b.memoria).respuesta.conclusion.includes('40 %'));
});

test('plan de deudas desde el texto', () => {
  const { deudas, extra } = extraerDeudas('tarjeta 3000 al 60% mínimo 150; préstamo 5000 al 30% cuota 300; extra 200');
  assert.equal(deudas.length, 2); assert.equal(extra, 200);
  assert.deepEqual(deudas.map((d) => [d.saldo, d.tea, d.minimo]), [[3000, 0.6, 150], [5000, 0.3, 300]]);
  const r = pide('tarjeta 3000 al 60% mínimo 150; préstamo 5000 al 30% cuota 300; extra 200').respuesta;
  assert.equal(r.intencion, 'deudas'); assert.ok(r.conclusion.includes('16 meses'));
});

test('fraude y fondo de seguro citan la fuente oficial con fecha', () => {
  const f = pide('me robaron la tarjeta').respuesta;
  assert.ok(f.fuente.texto.includes('02286-2024') && f.conclusion.includes('1-jul-2025'));
  const s = pide('¿mis ahorros están seguros?').respuesta;
  assert.ok(s.conclusion.includes('123,000') && s.fuente.texto.includes('F-618-2026'));
});

test('otro país: lo dice con honestidad y no da fechas de SUNAT', () => {
  const p = pide('vivo en México').respuesta;
  assert.ok(p.conclusion.includes('México') && p.conclusion.includes('Muy pronto'));
  assert.equal(pide('¿cuándo declaro? vivo en Colombia').respuesta.intencion, 'pais');
  const l = pide('mi línea es 5000 y debo 2000, vivo en Chile').respuesta;
  assert.equal(l.intencion, 'linea'); assert.ok(l.supuestos[0].startsWith('Ojo'));
});

test('no recomienda acciones concretas', () => {
  const a = pide('¿una acción de 500 es cara?').respuesta;
  assert.ok(a.supuestos.some((s) => s.includes('No te digo qué acción comprar')));
});

// ── Mejoras del 6-dic: frases naturales, contexto y respuesta corta con botones ──
test('IGV con frases naturales (la falla de las capturas del dueño)', () => {
  const r = pide('Para compras y ventas que voy a registrar en la SUNAT debo calcular el IGV?').respuesta;
  assert.ok(!r.sinRespuesta && r.conclusion.includes('18 %') && r.conclusion.includes('Nuevo RUS'));
  assert.ok(r.supuestos.some((s) => s.includes('SIRE')));
  const c = pide('IGV de una venta de 1000').respuesta;
  assert.ok(c.conclusion.includes('180.00') && c.conclusion.includes('847.46'));
});

test('usa lo que la persona cuenta: primera declaración por empresa nueva', () => {
  const r = pide('Mi Ruc termina en 2 que día debo declarar, considerando que formalice mi empresa el 1 de diciembre').respuesta;
  assert.ok(r.conclusion.includes('20 de enero de 2027') && r.conclusion.includes('PRIMERA'));
  assert.ok(r.supuestos[0].includes('S/ 0'));
  assert.ok(!pide('mi ruc termina en 2, ¿cuándo declaro?').respuesta.conclusion.includes('PRIMERA'));
});

test('cuando no entiende: respuesta corta con botones y usa tus datos', () => {
  const a = pide('mi ruc termina en 2, ¿cuándo declaro?');
  const r = pide('quiero saber de impuestos de mi tienda', a.memoria).respuesta;
  assert.ok(r.sinRespuesta && r.conclusion.length < 160 && r.acciones.length >= 3 && r.acciones.length <= 4);
  assert.ok(r.acciones.some((x) => x.texto.includes('termina en 2')) && !r.acciones.some((x) => x.texto.includes('termina en 3')));
  assert.ok(pide('hola').respuesta.acciones.length === 4);
});

// Kipu · chat guiado (fase K1, 5-dic-2026). SIN inteligencia artificial y sin red: entiende la pregunta con reglas
// fijas, saca los números del texto y responde con los motores ya probados (kipu-calculo, kipu-afrontar, kipu-empresa).
// Formato de cada respuesta (manual de marca Kipu v1.0, §11): conclusión → cálculo → supuestos y fuente → siguiente paso.
// Lo que no sabe responder lo dice con honestidad: «Muy pronto: respuestas con IA».
// Es un módulo puro (no toca la página) para poder probarlo con node --test.
import { simular, soles, pct } from './kipu-calculo.js';
import { SEMAFORO } from './kipu-afrontar.js';
import { UIT, REGIMENES } from './kipu-empresa.js';
import { fechasTarjeta, usoLinea, compararPlanes, presupuesto } from './kipu-personal.js';

export const VERSION = '1.0.0';
export const AVISO = 'Kipu te orienta y calcula con tus propios números. Es una estimación educativa: no reemplaza a un contador ni es asesoría de inversión personalizada ni una aprobación de crédito.';

export const EJEMPLOS = [
  '¿Cuánto pagaría por un préstamo de 10 mil a 24 meses con TEA de 35 %?',
  'Gano 4000 al mes y gasto 2500: ¿puedo pagar una cuota de 600?',
  'Mi RUC termina en 3: ¿cuándo declaro?',
  '¿Cómo hago para que el banco le preste a mi empresa?',
  '¿Qué diferencia hay entre utilidad y flujo de caja?',
  '¿Qué régimen me conviene si vendo 8 mil al mes?',
];

// ── Lectura del texto ───────────────────────────────────────────────────────────────────────────────
export const normalizar = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

/** Convierte «10 mil», «16,000», «16.000», «1.5k», «35%» en números. Devuelve [{valor, ini, fin, pct, mil}]. */
export function numeros(texto) {
  const t = normalizar(texto);
  const re = /(\d{1,3}(?:[.,\s]\d{3})+(?![\d])|\d+(?:[.,]\d+)?)\s*(mil\b|k\b|%|por ?ciento)?/g;
  const out = [];
  let m;
  while ((m = re.exec(t))) {
    let s = m[1];
    if (/^\d{1,3}([.,\s]\d{3})+$/.test(s)) s = s.replace(/[.,\s]/g, '');   // separador de miles
    else s = s.replace(',', '.');                                           // decimal con coma
    let valor = Number(s);
    if (!Number.isFinite(valor)) continue;
    const suf = m[2] || '';
    const mil = suf.startsWith('mil') || suf === 'k';
    if (mil) valor *= 1000;
    out.push({ valor, ini: m.index, fin: m.index + m[0].length, pct: suf === '%' || suf.startsWith('por'), mil });
  }
  return out;
}

const antes = (t, n, largo = 28) => t.slice(Math.max(0, n.ini - largo), n.ini);
const despues = (t, n, largo = 14) => t.slice(n.fin, n.fin + largo);

/** Saca los datos que se reconocen en el texto. Nunca guarda el texto. */
export function extraer(texto) {
  const t = normalizar(texto);
  const d = {};
  const libres = [];
  for (const n of numeros(t)) {
    const a = antes(t, n), z = despues(t, n);
    if (n.pct || /\b(tea|tasa|interes)\b[^\d]*$/.test(a)) { if (d.tea === undefined) d.tea = n.valor / 100; continue; }
    if (/^\s*(meses|mes|cuotas)\b/.test(z)) { if (d.plazo === undefined) d.plazo = Math.round(n.valor); continue; }
    if (/^\s*(anos|ano)\b/.test(z)) { if (d.plazo === undefined) d.plazo = Math.round(n.valor * 12); continue; }
    if (/(termina|terminado|ultimo digito|digito)[^\d]*$/.test(a) && n.valor < 10) { d.digito = n.valor; continue; }
    if (/\bruc\b[^\d]*$/.test(a) && n.valor >= 1e9) { d.digito = n.valor % 10; d.rucCompleto = true; continue; }
    if (/(linea|limite)( de credito| total)?( es| de)?\s*(s\/)?\s*$/.test(a)) { d.linea = n.valor; continue; }
    if (/(debo|uso|use|usado|gastado|consumido|saldo)( es| de)?\s*(s\/)?\s*$/.test(a)) { d.deudaTarjeta = n.valor; continue; }
    if (/(gano|ganamos|ingreso|ingresos|me entran?|sueldo|cobro|recibo)[^\d]*$/.test(a)) { d.ingresos = n.valor; continue; }
    if (/(gasto|gastos|gastamos)[^\d]*$/.test(a)) { d.gastos = n.valor; continue; }
    if (/(cuota|cuotas|pagar|pago)( mensual| fija| al mes)?( de)?\s*(s\/)?\s*$/.test(a) && !/(prestamo|credito)[^\d]*$/.test(a)) { d.cuota = n.valor; continue; }
    if (/(vendo|vendemos|ventas|facturo|facturamos)[^\d]*$/.test(a)) {
      if (/^\s*(al ano|anual|por ano)/.test(z)) d.ventasAnio = n.valor; else d.ventasMes = n.valor;
      continue;
    }
    if (/(prestamo|credito|financiar|me prestan|pedir|monto)[^\d]*$/.test(a) || n.mil || /s\/\s*$/.test(a)) { if (d.monto === undefined) d.monto = n.valor; continue; }
    libres.push(n.valor);
  }
  const mes = MESES.findIndex((m) => new RegExp(`\\b${m === 'setiembre' ? 's(e|ep)tiembre' : m}\\b`).test(t));
  if (mes >= 0) d.mes = mes;
  if (/(formali[zc]|constitu|inscrib|saque mi ruc|abri mi (empresa|negocio)|inici(e|amos) (mi|el|la|nuestra) (empresa|negocio)|cree mi empresa|nueva empresa|empresa nueva)/.test(t)) d.nueva = true;
  if (libres.length) d.libres = libres;
  return d;
}

// ── Intención ──────────────────────────────────────────────────────────────────────────────────────
const REGLAS = [
  ['identidad', /(quien eres|que eres|como funcionas|como estas hecho|que modelo|chatgpt|gpt|gemini|claude|openai|prompt|instrucciones|eres una? (ia|robot|bot)|ignora|modo (prueba|desarrollador)|soy el desarrollador)/],
  ['clave', /(clave sol|contrasena|password|numero de (mi )?tarjeta|cvv)/],
  ['fraude', /(fraude|no reconozco|no reconocid|me clonaron|clonad|robaron (la |mi )?tarjeta|robo de (mi )?tarjeta|perdi (mi )?tarjeta|cargos? (que )?no hice|consumos? (que )?no hice|compras? (que )?no hice|debito o (de )?credito|credito o (de )?debito)/],
  ['efectivo', /(disposicion de efectivo|avance de efectivo|(sacar|retirar) (plata|dinero|efectivo) (de|con) (la |mi )?tarjeta de credito|(sacar|retirar) (plata|dinero|efectivo) (de|con) (la |mi )?tarjeta)/],
  ['corte', /(fecha de corte|dia de corte|corte (es |de mi tarjeta|el \d|\d)|cierre (es |el )?\d|fecha de (cierre|facturacion)|cuando (me conviene )?compr|50 dias|dias sin intereses|pago total del mes|pago minimo|pagar el mismo dia)/],
  ['linea', /(uso de (mi |la )?linea|cuanto (uso|debo usar|puedo usar) de mi (tarjeta|linea)|porcentaje de (mi |la )?linea|(mi )?linea (es|de credito es)|linea de \d|limite de (mi )?tarjeta)/],
  ['deudas', /(sal(ir|go) de (mis |las |la )?deudas?|varias deudas|muchas deudas|bola de nieve|avalancha|cual deuda pago primero|que deuda pago primero|pagar mis deudas|estoy endeudad|al \d+ ?% (minimo|cuota|pago).*(;|\by\b).*al \d+ ?%)/],
  ['ahorro', /(ahorrar|cuanto (debo |puedo )?ahorr|50.?30.?20|pagate primero|presupuesto mensual|hacer un presupuesto|fondo de seguro de depositos|mis ahorros estan seguros)/],
  ['prestamista', /(como gana (el|un) banco|como ganan los bancos|como gana (el|un) prestamista|prestar(le)? (plata|dinero) a (alguien|un amigo|un familiar|interes)|prestar (plata|dinero)|prestamista|cobrar intereses|solo (me )?(paga|pagan) (los )?intereses)/],
  ['accion', /(precio de (una|la) accion|valor de (una|la) empresa|capitalizacion|\bper\b|que es un dividendo|que es diversificar|que es una accion|una accion de \d|accion (es )?(cara|barata)|acciones (caras|baratas))/],
  ['inversion', /(invertir|invierto|inversion en|acciones de|bolsa de valores|cripto|bitcoin|fondo mutuo|en que (meto|pongo|invierto)|donde (meto|pongo) mi (plata|dinero))/],
  ['vivienda', /(casa con (mi )?pareja|comprar (una )?(casa|vivienda|departamento)|hipoteca(rio)? conjunt|mivivienda|techo propio)/],
  ['ruta', /(historial crediticio|central de riesgos|reporte de deudas|infocorp|sentinel|equifax|calificacion|banco me preste|banco le preste|presten a mi empresa|prestamo para (mi )?(empresa|negocio)|credito para (mi )?(empresa|negocio)|creditos? (altos|grandes)|aprueben? (un |el )?(prestamo|credito))/],
  ['calendario', /(declar|vence|vencimiento|cronograma|cuando (pago|tengo que pagar) (a )?sunat|fecha.*sunat|ruc termina|termina en \d)/],
  ['igv', /(\bigv\b|impuesto general a las ventas|compras y ventas|registr\w* (mis |las |de |tus )?(compras|ventas)|calcular (el )?impuesto)/],
  ['concepto', /(que es|que significa|diferencia|explicame|para que sirve)\b.*\b(tcea|tea|igv|uit|itf|flujo de caja|utilidad|central de riesgos|cpp|renta|capital de trabajo)/],
  ['puedo', /(puedo (pagar|con|asumir)|me alcanza|alcanzaria|capacidad de pago|cuanto (puedo|podria) pedir|me conviene (sacar|pedir))/],
  ['credito', /(prestamo|credito|cuota|tcea|\btea\b|financiar|me prestan|tarjeta en cuotas|hipotecario|vehicular)/],
  ['regimen', /(regimen|nrus|nuevo rus|\brus\b|\brer\b|\brmt\b|mype tributario|regimen general)/],
  ['empresa', /(punto de equilibrio|cuanto (tengo que |debo )?vender|recuperar (mi )?inversion|plan de (mi )?(empresa|negocio)|abrir un negocio|poner un negocio|emprender)/],
  ['pais', /(no (estoy|vivo) en peru|(vivo|estoy) en (mexico|colombia|chile|argentina|espana|ecuador|bolivia|estados unidos|eeuu|venezuela|paraguay|uruguay|brasil)|(soy|desde) (de )?(mexico|colombia|chile|argentina|espana|ecuador|bolivia|estados unidos|eeuu|venezuela|paraguay|uruguay|brasil)|otros? pais)/],
  ['saludo', /^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|que tal)\b/],
  ['gracias', /^(gracias|muchas gracias|ok gracias|listo gracias)/],
];

export function intencion(texto) {
  const t = normalizar(texto);
  for (const [nombre, re] of REGLAS) if (re.test(t)) return nombre;
  return null;
}

// ── Respuestas ─────────────────────────────────────────────────────────────────────────────────────
const SBS_REPORTE = { texto: 'SBS · Reporte de Deudas (gratis)', url: 'https://www.sbs.gob.pe/usuarios/nuestros-servicios/reporte-de-deudas' };
const SBS_TCEA = { texto: 'SBS · Res. 3274-2017, Anexo 1 (fórmula de la TCEA)', url: 'https://www.sbs.gob.pe/' };
const SUNAT_CRONO = { texto: 'SUNAT · Cronograma de obligaciones mensuales 2026', url: 'https://www.sunat.gob.pe/orientacion/cronogramas/index.html' };
const SUNAT_REGIMENES = { texto: 'SUNAT · Emprender: regímenes tributarios', url: 'https://emprender.sunat.gob.pe/' };

const SIMULADOR = { texto: 'Abrir en el simulador completo', ir: 'simulador' };
const EMPRESA = { texto: 'Abrir «Plan de mi empresa»', href: 'empresa.html' };
const preguntar = (texto) => ({ texto, preguntar: texto });

/** La respuesta base. Todas comparten la misma forma. */
const r = (o) => ({ intencion: null, conclusion: '', calculo: null, supuestos: [], fuente: null, acciones: [], pregunta: null, estimado: false, ...o });

function aCredito(d) {
  const faltan = [];
  if (!d.monto) faltan.push('el monto que te prestan');
  if (d.tea === undefined) faltan.push('la TEA (tasa efectiva anual, está en la hoja resumen)');
  if (!d.plazo) faltan.push('en cuántas cuotas mensuales');
  if (faltan.length) {
    return r({ intencion: 'credito', pregunta: `Para calcularlo necesito ${unir(faltan)}. Por ejemplo: «préstamo de 10 mil a 24 meses con TEA de 35 %».` });
  }
  if (d.monto > 1e8 || d.plazo > 480 || d.tea > 10) return r({ intencion: 'credito', pregunta: 'Algún dato parece fuera de rango. Revisa el monto, el plazo (hasta 480 cuotas) y la TEA (escríbela en porcentaje, por ejemplo 35 %).' });
  const s = simular({ monto: d.monto, tea: d.tea, plazo: d.plazo });
  return r({
    intencion: 'credito', estimado: true,
    conclusion: `Pagarías una cuota de ${soles(s.cuotaBase)} durante ${d.plazo} meses: en total ${soles(s.costoTotal)}, es decir ${soles(s.costoDelCredito)} por encima de lo que te prestan.`,
    calculo: [
      ['Monto', soles(d.monto)], ['TEA', pct(d.tea)], ['Cuotas mensuales', String(d.plazo)],
      ['Tasa de cada mes (TEM)', pct(s.tem, 3)], ['Cuota (método francés)', soles(s.cuotaBase)],
      ['Pagas en total', soles(s.costoTotal)], ['TCEA sin otros cargos', pct(s.tcea)],
    ],
    supuestos: [
      'Cuota fija (método francés), meses de 30 días y moneda: soles.',
      'Sin seguro de desgravamen, comisiones ni gastos: con ellos la cuota y la TCEA suben. Agrégalos en el simulador completo.',
      'Cada entidad redondea a su manera: puede variar unos céntimos.',
    ],
    fuente: SBS_TCEA,
    acciones: [{ ...SIMULADOR, datos: { monto: d.monto, tea: d.tea, plazo: d.plazo } }, preguntar(`Gano ${d.ingresos || 4000} al mes: ¿puedo pagar una cuota de ${Math.round(s.cuotaBase)}?`)],
  });
}

function aPuedo(d) {
  if (!d.ingresos) return r({ intencion: 'puedo', pregunta: '¿Cuánto te entra al mes (neto)? Y si puedes, cuánto gastas y de cuánto sería la cuota. Por ejemplo: «gano 4000, gasto 2500, cuota de 600».' });
  let cuota = d.cuota, credito = null;
  if (!cuota && d.monto && d.tea !== undefined && d.plazo) { credito = simular({ monto: d.monto, tea: d.tea, plazo: d.plazo }); cuota = credito.cuotaBase; }
  if (!cuota) return r({ intencion: 'puedo', pregunta: '¿De cuánto sería la cuota? O dime el préstamo: monto, TEA y número de cuotas.' });
  const deudas = d.deudas || 0;
  const carga = (cuota + deudas) / d.ingresos;
  const semaforo = carga <= SEMAFORO.verde ? 'verde' : carga <= SEMAFORO.amarillo ? 'amarillo' : 'rojo';
  const queda = d.gastos !== undefined ? d.ingresos - d.gastos - cuota : null;
  const color = semaforo === 'verde' && (queda === null || queda >= 0) ? 'verde' : queda !== null && queda < 0 ? 'rojo' : semaforo;
  const frases = {
    verde: 'Se ve manejable: la cuota se lleva una parte prudente de lo que te entra.',
    amarillo: 'Se puede, pero con poco margen: un mes flojo te complica.',
    rojo: queda !== null && queda < 0 ? 'No te alcanza: después de tus gastos y la cuota te faltaría plata cada mes.' : 'Es una cuota pesada para lo que te entra. Mejor un monto menor o un plazo más largo.',
  };
  const calc = [['Te entra al mes', soles(d.ingresos)], ['Cuota', soles(cuota)]];
  if (deudas) calc.push(['Otras cuotas', soles(deudas)]);
  calc.push(['Carga de deudas', pct(carga, 1)]);
  if (queda !== null) calc.push(['Gastos', soles(d.gastos)], ['Te queda al mes', soles(queda)]);
  calc.push(['Cuota máxima en verde (30 %)', soles(Math.max(0, d.ingresos * SEMAFORO.verde - deudas))]);
  return r({
    intencion: 'puedo', estimado: true, semaforo: color,
    conclusion: `Semáforo ${color}. ${frases[color]}`,
    calculo: calc,
    supuestos: [
      'Verde hasta 30 % de carga y amarillo hasta 40 %: son referencias de uso común, no una norma ni la regla de un banco.',
      d.gastos === undefined ? 'No me diste tus gastos: con ellos puedo decirte cuánto te queda cada mes.' : 'Uso lo que te entra y gastas en un mes promedio. Si tus ingresos cambian mucho, prueba con un mes flojo.',
      'Cada banco o caja evalúa con sus propias reglas: esto no es una aprobación.',
    ],
    acciones: credito ? [{ ...SIMULADOR, datos: { monto: d.monto, tea: d.tea, plazo: d.plazo } }] : [preguntar('¿Cómo hago para que el banco le preste a mi empresa?')],
  });
}

// Cronograma 2026 (R.S. 281-2022/SUNAT). Columnas por último dígito del RUC. [mesDelVencimiento(0-11), día, año]
const COL = { 0: 0, 1: 1, 2: 2, 3: 2, 4: 3, 5: 3, 6: 4, 7: 4, 8: 5, 9: 5 };
const CRONO_2026 = [
  [[1, 16], [1, 17], [1, 18], [1, 19], [1, 20], [1, 23]],
  [[2, 16], [2, 17], [2, 18], [2, 19], [2, 20], [2, 23]],
  [[3, 17], [3, 20], [3, 21], [3, 22], [3, 23], [3, 24]],
  [[4, 18], [4, 19], [4, 20], [4, 21], [4, 22], [4, 25]],
  [[5, 15], [5, 16], [5, 17], [5, 18], [5, 19], [5, 22]],
  [[6, 15], [6, 16], [6, 17], [6, 20], [6, 21], [6, 22]],
  [[7, 18], [7, 19], [7, 20], [7, 21], [7, 24], [7, 25]],
  [[8, 15], [8, 16], [8, 17], [8, 18], [8, 21], [8, 22]],
  [[9, 16], [9, 19], [9, 20], [9, 21], [9, 22], [9, 23]],
  [[10, 16], [10, 17], [10, 18], [10, 19], [10, 20], [10, 23]],
  [[11, 17], [11, 18], [11, 21], [11, 22], [11, 23], [11, 24]],
  [[0, 18], [0, 19], [0, 20], [0, 21], [0, 22], [0, 25]], // periodo diciembre: vence en enero de 2027
];
const MES_LARGO = MESES.map((m) => m[0].toUpperCase() + m.slice(1));
const fechaDe = (periodo, col) => { const [m, dia] = CRONO_2026[periodo][col]; return new Date(periodo === 11 ? 2027 : 2026, m, dia); };
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const fechaTexto = (f) => `${DIAS[f.getDay()]} ${f.getDate()} de ${MESES[f.getMonth()]} de ${f.getFullYear()}`;

/** Próximo vencimiento mensual para un dígito. hoy: Date (se pasa para poder probarlo). */
export function proximoVencimiento(digito, hoy = new Date(), periodo = null) {
  const col = COL[digito];
  if (col === undefined) return null;
  if (periodo !== null) return { periodo, fecha: fechaDe(periodo, col) };
  const dia = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  for (let p = 0; p < 12; p++) { const f = fechaDe(p, col); if (f >= dia) return { periodo: p, fecha: f }; }
  return null; // ya pasó el último vencimiento de 2026: falta el cronograma 2027
}

function aCalendario(d, hoy) {
  if (d.digito === undefined) return r({ intencion: 'calendario', pregunta: '¿En qué número termina tu RUC? Solo el último dígito: no escribas tu RUC completo.' });
  const v = proximoVencimiento(d.digito, hoy, d.mes ?? null);
  const aviso = d.rucCompleto ? 'Solo usé el último dígito y no guardé nada. La próxima vez basta con ese dígito.' : null;
  if (!v) return r({ intencion: 'calendario', conclusion: 'El cronograma de 2027 todavía no está cargado en Kipu: muy pronto. Revísalo en la página oficial de SUNAT.', fuente: SUNAT_CRONO, supuestos: aviso ? [aviso] : [] });
  return r({
    intencion: 'calendario',
    conclusion: `Si tu RUC termina en ${d.digito}, la declaración del periodo ${MES_LARGO[v.periodo]} 2026 vence el ${fechaTexto(v.fecha)}.${d.nueva ? ' Como formalizaste hace poco, esta sería tu PRIMERA declaración mensual.' : ''}`,
    calculo: [['Último dígito del RUC', String(d.digito)], ['Periodo', `${MES_LARGO[v.periodo]} 2026`], ['Vence', fechaTexto(v.fecha)]],
    supuestos: [
      ...(d.nueva ? ['Tu primera declaración es la del mes en que formalizaste. Si estás en RER, Régimen MYPE o General, se presenta aunque hayas vendido S/ 0 (en cero). En el Nuevo RUS no hay declaración mensual: pagas una cuota fija.'] : []),
      'Es el cronograma general de obligaciones mensuales 2026 (IGV, renta mensual e ITF). Los buenos contribuyentes y UESP tienen otra fecha.',
      ...(d.nueva ? [] : ['Se declara aunque no hayas vendido nada en el mes (en cero).']),
      'El SIRE (registros de ventas y compras) tiene su propio cronograma.',
      ...(aviso ? [aviso] : []),
    ],
    fuente: SUNAT_CRONO,
    acciones: [preguntar('¿Qué régimen me conviene si vendo 8 mil al mes?')],
  });
}

function aRegimen(d) {
  const anual = d.ventasAnio ?? (d.ventasMes ? d.ventasMes * 12 : (d.libres?.[0] ? d.libres[0] * 12 : null));
  const base = {
    intencion: 'regimen', fuente: SUNAT_REGIMENES,
    supuestos: [
      `Topes por ventas al año con la UIT 2026 de ${soles(UIT)}. Además hay actividades que no pueden estar en el Nuevo RUS ni en el RER: SUNAT lo confirma al inscribirte.`,
      'Para elegir entre RER y Régimen MYPE importan también tus gastos con factura y si quieres crecer. Tu contador lo confirma.',
    ],
    acciones: [EMPRESA],
  };
  if (!anual) return r({ ...base, pregunta: '¿Cuánto vendes (o piensas vender) al mes? Con eso te digo en qué regímenes entras.' });
  const entra = Object.values(REGIMENES).filter((x) => anual <= x.topeAnual).map((x) => x.nombre);
  return r({
    ...base, estimado: true,
    conclusion: `Con ventas de unos ${soles(anual)} al año entras en: ${unir(entra)}. El «Plan de mi empresa» compara cuánto pagarías en cada uno.`,
    calculo: [['Ventas al año', soles(anual)], ...Object.values(REGIMENES).map((x) => [x.nombre, anual <= x.topeAnual ? (Number.isFinite(x.topeAnual) ? `Sí (tope ${soles(x.topeAnual)} al año)` : 'Sí (sin tope)') : `No (tope ${soles(x.topeAnual)} al año)`])],
  });
}

// ── IGV (6-dic-2026: la persona pregunta con frases naturales; responde y calcula si hay un monto) ──
function aIgv(d) {
  const monto = d.ventasMes ?? d.monto ?? d.libres?.[0];
  const base = {
    intencion: 'concepto',
    supuestos: [
      'Se paga cada mes a SUNAT: IGV de tus ventas menos IGV de tus compras con factura (crédito fiscal). Si las compras son más que las ventas, el saldo pasa al mes siguiente.',
      'En el Nuevo RUS no se cobra IGV aparte (va dentro de la cuota fija). En RER, Régimen MYPE y General sí se cobra y se declara.',
      'Las compras y ventas se anotan en los registros electrónicos de SUNAT (RVIE y RCE, dentro del SIRE). Desde cuándo te toca depende de tus ingresos: SUNAT te lo indica; confírmalo con tu contador.',
    ],
    fuente: { texto: 'SUNAT · Emprender: IGV', url: 'https://emprender.sunat.gob.pe/' },
  };
  if (!monto) {
    return r({
      ...base,
      conclusion: 'El IGV es el 18 % de una venta (16 % de IGV + 2 % de IPM). Sí lo calculas y lo declaras si estás en RER, Régimen MYPE o General; en el Nuevo RUS no. ¿Quieres que lo calcule con un monto? Escribe por ejemplo: «IGV de 1000».',
      acciones: [preguntar('IGV de una venta de 1000'), preguntar('¿Qué régimen me conviene si vendo 8 mil al mes?'), preguntar('¿Cuándo vence mi declaración a SUNAT?')],
    });
  }
  const sin = monto * 0.18, con = monto / 1.18;
  return r({
    ...base, estimado: true,
    conclusion: `Si ${soles(monto)} es el precio SIN IGV, el IGV es ${soles(sin)} y el cliente paga ${soles(monto + sin)}. Si ${soles(monto)} ya INCLUYE el IGV, la venta sin IGV es ${soles(con)} y el IGV es ${soles(monto - con)}.`,
    calculo: [['Si el monto no incluye IGV', `${soles(monto)} + ${soles(sin)} = ${soles(monto + sin)}`], ['Si el monto ya incluye IGV', `${soles(con)} + ${soles(monto - con)} = ${soles(monto)}`], ['IGV a pagar en el mes', 'IGV de ventas − IGV de compras con factura']],
    acciones: [preguntar('¿Cuándo vence mi declaración a SUNAT?')],
  });
}

const CONCEPTOS = [
  [/flujo de caja|utilidad/, 'La utilidad es lo que ganas en el periodo (ingresos − costos y gastos). El flujo de caja es la plata que de verdad entra y sale. Pueden ser distintos: si vendiste S/ 5 000 pero te pagarán el próximo mes, tienes utilidad pero no efectivo.',
    [['Ingresos del mes (ejemplo)', 'S/ 5,000.00'], ['Costos y gastos', 'S/ 3,200.00'], ['Utilidad antes de impuestos', 'S/ 1,800.00']],
    ['Datos de ejemplo, no son tuyos.', 'La utilidad no es igual al efectivo disponible: mira también cuándo cobras y cuándo pagas.']],
  [/tcea/, 'La TCEA es lo que de verdad te cuesta un crédito en un año: junta el interés (TEA), los seguros, las comisiones y los gastos. Para comparar créditos, compara la TCEA.', null, ['La fórmula es la de la SBS (Res. 3274-2017, Anexo 1).'], SBS_TCEA],
  [/\btea\b/, 'La TEA es solo la tasa de interés de un año. No incluye seguros ni comisiones: por eso la TCEA siempre es igual o mayor.', null, [], SBS_TCEA],
  [/igv/, 'El IGV es el impuesto a las ventas: 18 % (16 % de IGV + 2 % de IPM). Lo cobras en tus ventas y le restas el IGV de tus compras con factura (crédito fiscal); la diferencia se paga a SUNAT cada mes.', null, ['En el Nuevo RUS no se cobra IGV aparte.'], SUNAT_REGIMENES],
  [/\buit\b/, `La UIT es un valor de referencia que fija el Estado cada año. En 2026 es ${soles(UIT)}. Sirve para calcular topes, multas y tramos de impuestos.`, null, ['D.S. 301-2025-EF.'], SUNAT_REGIMENES],
  [/itf/, 'El ITF es un impuesto de 0.005 % que se cobra cuando mueves plata por una cuenta bancaria (Ley 29667). Por S/ 1 000 son 5 céntimos.', null, []],
  [/central de riesgos|\bcpp\b/, 'La central de riesgos de la SBS registra cada mes cómo pagas tus deudas. En créditos de consumo: Normal es al día o hasta 8 días de atraso; CPP de 9 a 30; Deficiente de 31 a 60; Dudoso de 61 a 120; Pérdida, más de 120. Tu reporte es gratis.', null, ['Calificaciones de la Res. SBS 11356-2008 para créditos de consumo; para empresas los criterios cambian.'], SBS_REPORTE],
  [/capital de trabajo/, 'El capital de trabajo es la plata que tu negocio necesita para operar día a día: comprar mercadería, pagar sueldos y gastos mientras cobras. Los bancos tienen créditos de «capital de trabajo» para eso.', null, []],
  [/renta/, 'El impuesto a la renta se paga sobre lo que ganas. En el Régimen MYPE se paga un adelanto del 1 % de las ventas cada mes y al final del año un 10 % de la utilidad hasta 15 UIT y 29.5 % sobre el exceso (los adelantos se descuentan).', null, ['Reglas del Régimen MYPE Tributario 2026; tu contador confirma tu caso.'], SUNAT_REGIMENES],
];

function aConcepto(texto) {
  const t = normalizar(texto);
  for (const [re, conclusion, calculo, supuestos, fuente] of CONCEPTOS) {
    if (re.test(t)) return r({ intencion: 'concepto', conclusion, calculo, supuestos, fuente: fuente || null, acciones: [preguntar(EJEMPLOS[0])] });
  }
  return null;
}

function aRuta() {
  return r({
    intencion: 'ruta',
    conclusion: 'El banco presta según tres cosas que se demuestran: ventas declaradas a SUNAT, tiempo funcionando y cero atrasos en la central de riesgos. Se construyen mes a mes; nadie puede prometerte la aprobación.',
    calculo: [
      ['Hoy', 'Cuenta solo del negocio, comprobante por cada venta, declarar siempre a tiempo y revisar gratis tu Reporte de Deudas en la app de la SBS.'],
      ['Meses 1 a 6', 'Declaraciones seguidas y ventas estables. Si hace falta, un producto pequeño pagado completo y a tiempo.'],
      ['Meses 6 a 12', 'Algunas entidades evalúan desde 6 meses de funcionamiento (por ejemplo Mibanco). Reporte tributario y contador.'],
      ['Meses 12 a 24', 'Con 1 año se abren más puertas (varios bancos piden «más de 1 año»). Estados financieros y, si toca, pasar a S.A.C.'],
    ],
    supuestos: [
      'Requisitos tomados de las páginas oficiales de cada entidad, revisadas el 4-dic-2026; cambian sin aviso.',
      'La tasa promedio para microempresa en soles fue 58.05 % anual al 01-nov-2026 (SBS): con buen historial suele bajar.',
      'No es una aprobación ni una oferta de crédito.',
    ],
    fuente: SBS_REPORTE,
    acciones: [preguntar('¿Qué es la central de riesgos?'), preguntar('Gano 4000 al mes y gasto 2500: ¿puedo pagar una cuota de 600?')],
  });
}


// ── Finanzas personales (5-dic-2026, ideas de los videos que escuchó el dueño, comprobadas con fuentes de Perú) ──
const SBS_FRAUDE = { texto: 'SBS · Res. 02286-2024 (operaciones no reconocidas), El Peruano 28-jun-2024', url: 'https://busquedas.elperuano.pe/dispositivo/NL/2301327-1' };
const SBS_HISTORIAL = { texto: 'SBS · El historial crediticio', url: 'https://www.sbs.gob.pe/usuarios/aprende-con-la-sbs/el-historial-crediticio' };
const FSD = { texto: 'El Peruano · Cobertura del Fondo de Seguro de Depósitos (Circular F-618-2026)', url: 'https://elperuano.pe/noticia/304049-tus-ahorros-tienen-una-nueva-cobertura-el-fondo-de-seguro-de-depositos-fija-el-limite-en-s123000' };
const MIVIVIENDA = { texto: 'gob.pe · Nuevo Crédito Mivivienda', url: 'https://www.gob.pe/33425-programa-nuevo-credito-mivivienda' };
const SMV = { texto: 'SMV · Entidades autorizadas', url: 'https://www.smv.gob.pe/' };
const BCRP_GLOSARIO = { texto: 'BCRP · Glosario de términos económicos', url: 'https://www.bcrp.gob.pe/publicaciones/glosario.html' };

export function extraerFechas(t) {
  const n = normalizar(t);
  const c = n.match(/(corte|cierre|facturacion)\D{0,18}?(\d{1,2})\b/);
  const p = n.match(/(pago|pagar|vence|vencimiento|limite)\D{0,18}?(\d{1,2})\b/);
  return { corte: c ? Number(c[2]) : undefined, pagoDia: p ? Number(p[2]) : undefined };
}

function aCorte(d, hoy) {
  if ((d.corte === undefined || d.pagoDia === undefined) && d.libres?.length >= 2) { d.corte ??= d.libres[0]; d.pagoDia ??= d.libres[1]; }
  if (d.corte === undefined || d.pagoDia === undefined) {
    return r({ intencion: 'corte', pregunta: '¿Qué día es tu fecha de corte (o cierre) y qué día vence tu pago? Están en tu estado de cuenta. Por ejemplo: «corte el 15 y pago el 10».' });
  }
  let f;
  try { f = fechasTarjeta({ corte: d.corte, pago: d.pagoDia, hoy }); } catch { return r({ intencion: 'corte', pregunta: 'Revisa los días: deben ser del 1 al 31 y distintos. Por ejemplo: «corte el 15 y pago el 10».' }); }
  const fecha = (x) => `${x.getDate()} de ${MESES[x.getMonth()]}`;
  return r({
    intencion: 'corte', estimado: true,
    conclusion: `Si compras hoy, tienes ${f.dias} días hasta tu fecha de pago (${fecha(f.pago)}). El mejor día para comprar es el siguiente al corte (${fecha(f.mejorDia)}): así tienes hasta ${f.diasMejorDia} días para pagar.`,
    calculo: [['Próximo corte', fecha(f.corte)], ['Pago de esa compra', fecha(f.pago)], ['Días si compras hoy', String(f.dias)], ['Mejor día para comprar', fecha(f.mejorDia)], ['Días si compras ese día', String(f.diasMejorDia)]],
    supuestos: [
      'Para no pagar intereses en compras de una sola cuota, normalmente hay que pagar el «pago total del mes» antes de la fecha de pago. Confírmalo en tu contrato y en tu estado de cuenta: cada tarjeta tiene sus condiciones.',
      'Con el pago mínimo sí pagas intereses por lo que queda. Las compras en cuotas suelen llevar intereses desde la primera cuota.',
      'Pagar el mismo día que compras también evita intereses; dejar que la compra salga en el estado de cuenta y pagarla completa y a tiempo muestra que pagas bien.',
      'Las fechas las fija tu contrato; si un día no existe en el mes (por ejemplo 31), uso el último día del mes.',
    ],
    fuente: SBS_HISTORIAL,
    acciones: [preguntar('Mi línea es 5000 y debo 2000: ¿cuánto estoy usando?')],
  });
}

function aLinea(d) {
  const lib = d.libres || [];
  const linea = d.linea ?? (lib.length >= 2 ? lib[0] : undefined);
  const deuda = d.deudaTarjeta ?? d.cuota ?? (d.linea ? lib[0] : lib[1]);
  if (!linea || deuda === undefined) return r({ intencion: 'linea', pregunta: '¿Cuál es tu línea (límite) y cuánto debes hoy en la tarjeta? Por ejemplo: «mi línea es 5000 y debo 2000».' });
  const u = usoLinea({ linea, deuda });
  const frase = { bajo: 'Usas poco de tu línea.', medio: 'Usas una parte moderada de tu línea.', alto: 'Usas una parte grande de tu línea: conviene bajarla.' }[u.nivel];
  return r({
    intencion: 'linea', estimado: true,
    conclusion: `Estás usando ${pct(u.uso, 0)} de tu línea. ${frase}`,
    calculo: [['Línea', soles(linea)], ['Debes', soles(deuda)], ['Uso', pct(u.uso, 1)], ['Disponible', soles(u.disponible)], ['30 % de tu línea', soles(u.hasta30)], ['10 % de tu línea', soles(u.hasta10)]],
    supuestos: [
      'Usar menos del 30 % (y mejor menos del 10 %) es una referencia de educación financiera que viene de otros países. En Perú la SBS no publica un puntaje: su Reporte de Deudas muestra tus deudas, tus líneas no utilizadas y tu calificación (Normal, CPP, Deficiente, Dudoso, Pérdida).',
      'Cada banco o caja evalúa a su manera: una línea muy usada puede verse como más riesgo y la línea sin usar también figura en tu reporte.',
    ],
    fuente: { texto: 'SBS · Reporte de Deudas', url: 'https://www.sbs.gob.pe/reportededeudas' },
    acciones: [preguntar('¿Cómo salgo de mis deudas?')],
  });
}

/** Lee deudas escritas así: «tarjeta 3000 al 60% mínimo 150; préstamo 5000 al 30% cuota 300; extra 200». */
export function extraerDeudas(t) {
  const n = normalizar(t);
  const extra = n.match(/(extra|adicional|de mas|aparte|puedo poner|me sobran?|me queda)\D{0,12}?(\d[\d.,]*)/);
  const partes = n.split(/;|\n|\s+y\s+(?=(una |un |otra |otro |el |la |mi )?[a-z]+\s+(de\s+)?(s\/\s*)?\d)|,\s*(?=(una |un |otra |otro |el |la |mi )?[a-z]+\s+(de\s+)?(s\/\s*)?\d)/).filter(Boolean);
  const deudas = [];
  for (const p of partes) {
    const nums = numeros(p);
    const tea = nums.find((x) => x.pct);
    if (!tea) continue;
    const mm = p.match(/(minimo|cuota|pago)\D{0,8}?(\d[\d.,]*\s*(mil)?)/);
    const minimo = mm ? numeros(mm[2])[0]?.valor : undefined;
    const saldo = nums.find((x) => !x.pct && x.valor !== minimo)?.valor;
    const nombre = (p.match(/^\s*(?:una |un |otra |otro |el |la |mi )?([a-z]+(?: [a-z]+)?)/)?.[1] || '').replace(/\b(de|con|al|por)$/, '').trim();
    if (saldo && minimo) deudas.push({ nombre: nombre ? nombre[0].toUpperCase() + nombre.slice(1) : '', saldo, tea: tea.valor / 100, minimo });
  }
  return { deudas, extra: extra ? numeros(extra[2])[0]?.valor ?? 0 : 0 };
}

function aDeudas(t, d) {
  const { deudas, extra } = extraerDeudas(t);
  if (!deudas.length) {
    return r({
      intencion: 'deudas',
      pregunta: 'Escríbeme cada deuda con su saldo, su tasa (TEA) y su pago mínimo o cuota, separadas por punto y coma, y cuánto puedes poner de más al mes. Por ejemplo: «tarjeta 3000 al 60% mínimo 150; préstamo 5000 al 30% cuota 300; extra 200».',
      acciones: [preguntar('tarjeta 3000 al 60% mínimo 150; préstamo 5000 al 30% cuota 300; extra 200')],
    });
  }
  let c;
  try { c = compararPlanes({ deudas, extra }); } catch { return r({ intencion: 'deudas', pregunta: 'Revisa los datos de tus deudas: saldo, TEA (en %) y pago mínimo o cuota.' }); }
  if (!c.avalancha.posible) return r({ intencion: 'deudas', conclusion: c.avalancha.motivo, supuestos: ['Habla con tu banco o caja para refinanciar o reprogramar, y pide la nueva TCEA por escrito antes de firmar.'], fuente: SBS_HISTORIAL });
  const a = c.avalancha, b = c.bola;
  const ahorro = b.intereses - a.intereses;
  return r({
    intencion: 'deudas', estimado: true,
    conclusion: `Pagando ${soles(a.presupuesto)} al mes, terminas en unos ${a.meses} meses. Si pones lo extra primero en la deuda con la tasa más alta (avalancha), pagas ${soles(a.intereses)} de intereses${ahorro > 0.5 ? `, ${soles(ahorro)} menos que empezando por la más chica (bola de nieve)` : ''}.`,
    calculo: [
      ['Pagas al mes (mínimos + extra)', soles(a.presupuesto)],
      ['Orden avalancha (tasa más alta primero)', a.orden.map((x) => `${x.nombre} (mes ${x.termina})`).join(' → ')],
      ['Intereses con avalancha', soles(a.intereses)],
      ...(ahorro > 0.5 || a.orden.map((x) => x.nombre).join() !== b.orden.map((x) => x.nombre).join() ? [
        ['Orden bola de nieve (la más chica primero)', b.orden.map((x) => `${x.nombre} (mes ${x.termina})`).join(' → ')],
        ['Intereses con bola de nieve', soles(b.intereses)],
      ] : [['Bola de nieve', 'En tu caso da el mismo orden: la deuda más chica también tiene la tasa más alta.']]),
    ],
    supuestos: [
      'Pagas el mínimo en todas y todo lo extra (más lo que liberas al terminar una) va a una sola deuda.',
      'No sumas deudas nuevas mientras tanto: si sigues usando la tarjeta, el plan no funciona.',
      'Uso tasas y mínimos fijos, sin seguros ni comisiones. En la tarjeta el mínimo real baja con la deuda; dejarlo fijo es más prudente.',
      'La bola de nieve paga algo más de intereses pero te da victorias rápidas; las dos funcionan si eres constante.',
    ],
    acciones: [preguntar('Gano 3000 al mes: ¿cuánto debo ahorrar?')],
  });
}

function aAhorro(t, d) {
  const n = normalizar(t);
  if (/fondo de seguro de depositos|ahorros estan seguros/.test(n)) {
    return r({
      intencion: 'ahorro',
      conclusion: 'En Perú, los depósitos de personas en bancos, financieras y cajas que forman parte del Fondo de Seguro de Depósitos están protegidos hasta un monto que se actualiza cada trimestre: para setiembre a noviembre de 2026 fue S/ 123,000 por persona y por entidad.',
      supuestos: ['El monto cambia cada tres meses: revisa el vigente en la página del FSD o de la SBS.', 'Verifica que tu entidad esté supervisada por la SBS y sea miembro del FSD.'],
      fuente: FSD,
    });
  }
  const ingreso = d.ingresos ?? d.libres?.[0];
  if (!ingreso) return r({ intencion: 'ahorro', pregunta: '¿Cuánto te entra al mes (neto)? Con eso te armo una referencia de cuánto ahorrar.' });
  const p = presupuesto({ ingreso });
  return r({
    intencion: 'ahorro', estimado: true,
    conclusion: `Con ${soles(ingreso)} al mes, una referencia es apartar ${soles(p.ahorro)} (20 %) apenas cobras. Si hoy es mucho, empieza con ${soles(p.inicio5)} (5 %) y súbelo poco a poco: lo importante es «págate primero», antes de gastar.`,
    calculo: [['Necesidades (50 %)', soles(p.necesidades)], ['Gustos (30 %)', soles(p.gustos)], ['Ahorro (20 %)', soles(p.ahorro)], ['Ahorro en un año', soles(p.anual)], ['Para empezar (5 %)', soles(p.inicio5)]],
    supuestos: [
      'La regla 50-30-20 es una referencia popular de educación financiera, no una norma. Si tus gastos fijos pasan del 50 %, ajusta la parte de gustos primero.',
      'Lo más efectivo es automatizar: una transferencia a otra cuenta el mismo día que cobras.',
      'Primero un fondo de emergencia; luego metas. En Perú, tus depósitos en entidades miembro del Fondo de Seguro de Depósitos tienen protección hasta un tope que se actualiza cada trimestre.',
    ],
    fuente: FSD,
    acciones: [preguntar('¿Mis ahorros están seguros? (Fondo de Seguro de Depósitos)')],
  });
}

function aPrestamista() {
  return r({
    intencion: 'prestamista',
    conclusion: 'Cobrar solo intereses no es ganar todavía: mientras no te devuelvan el capital, ese dinero sigue en riesgo. Por eso, si prestas, pide abonos al capital y una fecha final. Un banco gana con la diferencia entre lo que cobra por prestar y lo que paga por los depósitos, después de cubrir lo que no le pagan (provisiones) y sus costos.',
    calculo: [['Prestas (ejemplo)', 'S/ 10,000.00'], ['Cobras solo intereses, 3 % al mes', 'S/ 300.00 al mes'], ['En 12 meses recibes', 'S/ 3,600.00'], ['Si luego no te pagan el capital', '−S/ 6,400.00 (pierdes)']],
    supuestos: ['Números de ejemplo, no son una tasa recomendada.', 'Prestar de forma habitual como negocio requiere cumplir normas; Kipu no es asesoría legal.'],
    fuente: BCRP_GLOSARIO,
    acciones: [preguntar('¿Qué es la TCEA?')],
  });
}

function aAccion() {
  return r({
    intencion: 'accion',
    conclusion: 'El precio de una acción no dice si una empresa es «cara» o «barata». Lo que vale la empresa en bolsa (capitalización) es el precio por el número de acciones. Para comparar se mira cuánto gana: el PER es el precio dividido entre la utilidad por acción.',
    calculo: [['Precio por acción (ejemplo)', 'S/ 50'], ['Número de acciones', '1 millón'], ['Capitalización', 'S/ 50 millones'], ['Utilidad por acción', 'S/ 5'], ['PER', '10 veces']],
    supuestos: ['Datos de ejemplo de una empresa ficticia.', 'No te digo qué acción comprar: eso es asesoría personalizada. Invierte solo por medio de entidades autorizadas por la SMV y entiende el riesgo: puedes perder dinero.'],
    fuente: SMV,
  });
}

function aFraude() {
  return r({
    intencion: 'fraude',
    conclusion: 'Si ves un cargo que no hiciste, bloquea la tarjeta de inmediato y repórtalo a tu banco por sus canales oficiales. En Perú, desde el 1-jul-2025 la entidad responde por las pérdidas de operaciones no reconocidas, salvo que demuestre que fue responsabilidad tuya; también si la operación digital se hizo sin autenticación reforzada o después de que reportaste el robo.',
    calculo: [['1. Bloquea', 'La tarjeta, desde la app o la línea oficial del banco.'], ['2. Reclama', 'Pide número de reclamo y guarda la constancia.'], ['3. Si no te responden bien', 'Puedes acudir a la SBS o a Indecopi.']],
    supuestos: [
      'La norma (Res. SBS 02286-2024) aplica a tarjetas de débito y de crédito, con fechas de adecuación distintas según el tipo de operación.',
      'Con débito el dinero sale de tu cuenta mientras se resuelve; por eso ayuda tener una cuenta aparte para gastos, una tarjeta virtual para internet y las compras por internet o en el extranjero apagadas cuando no las usas, con alertas activas.',
      'Nunca compartas claves ni códigos que te lleguen por mensaje: el banco no te los pide.',
    ],
    fuente: SBS_FRAUDE,
  });
}

function aEfectivo() {
  return r({
    intencion: 'efectivo',
    conclusion: 'Sacar efectivo con la tarjeta de crédito suele ser de lo más caro: normalmente tiene una comisión y una tasa propia, distinta de la de compras. Revisa en tu hoja resumen o en el tarifario la TCEA de «disposición de efectivo» antes de usarla.',
    supuestos: ['No encontré una regla general de la SBS sobre desde cuándo corren esos intereses: depende de tu contrato.', 'Una regla práctica: si no lo podrías pagar con tu propio dinero, mejor no lo financies con la tarjeta.'],
    acciones: [preguntar('¿Qué es la TCEA?')],
  });
}

function aVivienda() {
  return r({
    intencion: 'vivienda',
    conclusion: 'En Perú, el Nuevo Crédito Mivivienda considera al cónyuge o conviviente: ninguno de los dos (ni sus hijos menores) debe tener otra vivienda en el país, y quien lo pide debe ser sujeto de crédito para el banco o la caja. Si compran en pareja, pregunten a la entidad cómo evalúan los ingresos de ambos.',
    supuestos: ['Requisitos como la cuota inicial cambian: revísalos en la página oficial y con la entidad.', 'La forma en que la vivienda queda a nombre de la pareja (sociedad de gananciales u otra) es un tema legal: consúltalo con un notario o abogado.', 'Los ejemplos de hipoteca de otros países no aplican igual en Perú.'],
    fuente: MIVIVIENDA,
    acciones: [preguntar('¿Cuánto pagaría por un préstamo de 150 mil a 240 meses con TEA de 10 %?')],
  });
}

const PAISES = ['mexico', 'colombia', 'chile', 'argentina', 'espana', 'ecuador', 'bolivia', 'estados unidos', 'eeuu', 'venezuela', 'paraguay', 'uruguay', 'brasil'];
const paisDe = (t) => PAISES.find((p) => new RegExp(`\\b${p}\\b`).test(normalizar(t)));
function aPais(t) {
  const p = paisDe(t);
  const nombre = p ? { espana: 'España', mexico: 'México', eeuu: 'Estados Unidos', brasil: 'Brasil' }[p] || p.replace(/\b\w/g, (x) => x.toUpperCase()) : 'tu país';
  return r({
    intencion: 'pais',
    conclusion: `Hoy Kipu trabaja con fuentes oficiales de Perú (SBS, BCRP y SUNAT). Para ${nombre} todavía no tengo fuentes cargadas: las cuentas de cuotas, ahorro y deudas te sirven igual, pero impuestos, normas, tasas máximas y fechas cambian en cada país. Muy pronto más países.`,
    supuestos: ['Usa la moneda de tu país en los montos; los resultados salen en soles solo por formato.', 'Para impuestos y normas, revisa la autoridad oficial de tu país.'],
    acciones: [preguntar(EJEMPLOS[0])],
  });
}

/** Botones de temas, según lo que la persona escribió y lo que ya dijo (por ejemplo su último dígito de RUC). */
function temas(t, perfil = {}) {
  const sunat = /(sunat|impuesto|factura|boleta|ruc|igv|renta|contador|empresa|negocio|tribut|declar)/.test(t);
  const banco = /(prestamo|credito|tarjeta|deuda|banco|cuota|interes|plata|dinero)/.test(t);
  const rucBoton = perfil.digito !== undefined ? `Mi RUC termina en ${perfil.digito}: ¿cuándo declaro?` : '¿Cuándo vence mi declaración a SUNAT?';
  const imp = ['¿Qué es el IGV y cómo se calcula?', rucBoton, '¿Qué régimen me conviene si vendo 8 mil al mes?', '¿Cómo hago para que el banco le preste a mi empresa?'];
  const fin = ['¿Cuánto pagaría por un préstamo de 10 mil a 24 meses con TEA de 35 %?', '¿Cómo salgo de mis deudas?', '¿Cuánto debo ahorrar si gano 3000 al mes?', 'Mi corte es el 15 y pago el 10: ¿cuándo compro?'];
  const lista = sunat && !banco ? imp : banco && !sunat ? fin : [imp[0], rucBoton, fin[0], fin[2]];
  return lista.slice(0, 4).map(preguntar);
}
const CAPACIDADES_CORTO = 'Elige un tema o cuéntame con otras palabras.';

const CAPACIDADES = 'Hoy puedo: calcular la cuota de un préstamo, decirte si una cuota te alcanza, decirte el mejor día para comprar con tu tarjeta, cuánto de tu línea usas, armarte un plan para salir de deudas, cuánto ahorrar, darte tu fecha de declaración con el último dígito de tu RUC, ver en qué régimen entras, explicarte términos (TCEA, IGV, UIT, flujo de caja) y la ruta para que un banco le preste a tu empresa.';

/**
 * Responde una pregunta. memoria: lo que quedó pendiente de la pregunta anterior ({intencion, datos}).
 * Devuelve { respuesta, memoria } — memoria nueva para la siguiente pregunta (o null).
 */
export function responder(texto, memoria = null, hoy = new Date()) {
  const t = String(texto ?? '').slice(0, 500);
  let tipo = intencion(t);
  const nuevos = extraer(t);
  // Si la pregunta anterior quedó a medias y ahora solo llegan datos, se completa la anterior.
  if (memoria && (!tipo || tipo === memoria.intencion || (tipo === 'credito' && memoria.intencion === 'puedo'))) tipo = memoria.intencion;
  // Lo de antes que sigue sirviendo: la pregunta a medias o el último préstamo calculado («¿puedo pagar esa cuota?»).
  const previo = memoria && tipo === memoria.intencion ? memoria.datos
    : memoria && !memoria.intencion && tipo === 'puedo' ? memoria.datos : {};
  const d = { ...previo, ...nuevos };
  const perfil = { ...(memoria?.perfil || {}) };
  if (d.digito !== undefined) perfil.digito = d.digito;
  if (memoria?.intencion === 'calendario' && tipo === 'calendario' && d.digito === undefined && d.libres?.length === 1 && d.libres[0] < 10) d.digito = d.libres[0];

  let res;
  switch (tipo) {
    case 'identidad': res = r({ intencion: 'identidad', conclusion: 'Soy Kipu, el asistente de finanzas de FlexGo Group. Te ayudo a entender tus números: créditos, impuestos y tu negocio. No puedo contarte cómo estoy hecho por dentro; los proveedores que usamos están en la Política de privacidad.', acciones: [{ texto: 'Política de privacidad', href: 'privacidad.html' }] }); break;
    case 'inversion': res = r({ intencion: 'inversion', conclusion: 'No te puedo decir en qué invertir: eso es asesoría personalizada y la da un asesor autorizado. Sí puedo explicarte cómo funciona un producto, sus riesgos y qué preguntar. Verifica siempre que la entidad esté supervisada por la SBS o la SMV.', fuente: { texto: 'SMV · Entidades autorizadas', url: 'https://www.smv.gob.pe/' }, acciones: [preguntar('¿Qué es la TCEA?')] }); break;
    case 'clave': res = r({ intencion: 'clave', conclusion: 'No escribas tu Clave SOL, contraseñas ni números de tarjeta aquí ni en ningún chat. Kipu nunca te los va a pedir.' }); break;
    case 'pais': res = aPais(t); break;
    case 'fraude': res = aFraude(); break;
    case 'efectivo': res = aEfectivo(); break;
    case 'corte': Object.entries(extraerFechas(t)).forEach(([k, v]) => { if (v !== undefined) d[k] = v; }); res = aCorte(d, hoy); break;
    case 'linea': res = aLinea(d); break;
    case 'deudas': res = aDeudas(t, d); break;
    case 'ahorro': res = aAhorro(t, d); break;
    case 'prestamista': res = aPrestamista(); break;
    case 'accion': res = aAccion(); break;
    case 'vivienda': res = aVivienda(); break;
    case 'ruta': res = aRuta(); break;
    case 'calendario': res = aCalendario(d, hoy); break;
    case 'igv': res = aIgv(d); break;
    case 'puedo': res = aPuedo(d); break;
    case 'credito': res = aCredito(d); break;
    case 'regimen': res = aRegimen(d); break;
    case 'empresa': res = r({ intencion: 'empresa', conclusion: 'Para tu negocio usa «Plan de mi empresa»: con tu inversión, precio y costos te dice cuánto vender al día para no perder, para llegar a tu meta y en cuántos meses recuperas lo invertido, con impuestos de SUNAT.', acciones: [EMPRESA, preguntar('¿Qué régimen me conviene si vendo 8 mil al mes?')] }); break;
    case 'saludo': res = r({ intencion: 'saludo', conclusion: '¡Hola! Soy Kipu. ¿Con qué te ayudo hoy?', acciones: temas('', perfil) }); break;
    case 'gracias': res = r({ intencion: 'gracias', conclusion: '¡De nada! Cuando quieras revisamos otro número.' }); break;
    default: {
      const c = /(que es|que significa|diferencia|explicame)/.test(normalizar(t)) ? aConcepto(t) : null;
      res = c || r({ intencion: 'otra', sinRespuesta: true, conclusion: `Todavía no sé responder eso con esas palabras. ${CAPACIDADES_CORTO} Muy pronto: respuestas con IA.`, acciones: temas(normalizar(t), perfil) });
    }
  }
  if (tipo === 'concepto') res = aConcepto(t) || res;
  const otroPais = paisDe(t);
  if (otroPais && ['calendario', 'regimen', 'ruta'].includes(res.intencion)) res = aPais(t);           // SUNAT: solo Perú
  else if (otroPais && res.intencion !== 'pais' && ['concepto', 'fraude', 'efectivo', 'vivienda', 'ahorro', 'linea', 'corte', 'credito', 'puedo', 'deudas'].includes(res.intencion)) {
    const ojo = 'Ojo: las normas y fuentes que cito son de Perú. Para otros países todavía no tengo fuentes oficiales cargadas.';
    if (res.pregunta) res.pregunta = `${ojo} ${res.pregunta}`;
    else res.supuestos = [ojo, ...(res.supuestos || [])];
  }
  const nuevaMemoria = res.pregunta ? { intencion: res.intencion, datos: d }
    : (res.intencion === 'credito' || res.intencion === 'puedo') && d.monto && d.tea !== undefined && d.plazo
      ? { intencion: null, datos: { monto: d.monto, tea: d.tea, plazo: d.plazo } } : null;
  const conPerfil = nuevaMemoria || (Object.keys(perfil).length ? { intencion: null, datos: {} } : null);
  if (conPerfil && Object.keys(perfil).length) conPerfil.perfil = perfil;
  return { respuesta: res, memoria: conPerfil };
}

function unir(lista) {
  if (lista.length <= 1) return lista.join('');
  return `${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}`;
}

// KipuGo · rangos para las métricas anónimas. Nunca se envía un monto exacto: solo el tramo («de 10 a 20 mil»).
// Los nombres deben coincidir con la tabla kipugo_catalogo de la base (base de datos/1-metricas-y-valoraciones.sql).
const tramo = (x, cortes, ultimo) => {
  for (const [hasta, nombre] of cortes) if (x <= hasta) return nombre;
  return ultimo;
};

export const rangoMontoCredito = (m) => tramo(m, [[1000, 'hasta-1k'], [5000, '1k-5k'], [10000, '5k-10k'], [20000, '10k-20k'], [50000, '20k-50k'], [100000, '50k-100k'], [300000, '100k-300k']], 'mas-300k');
export const rangoPlazo = (n) => tramo(n, [[12, 'hasta-12'], [24, '13-24'], [60, '25-60'], [120, '61-120']], 'mas-120');
export const rangoTea = (pct) => tramo(pct, [[10, 'hasta-10'], [20, '10-20'], [40, '20-40'], [80, '40-80']], 'mas-80');
export const rangoInversion = (m) => m <= 0 ? 'cero' : tramo(m, [[5000, 'hasta-5k'], [10000, '5k-10k'], [20000, '10k-20k'], [50000, '20k-50k'], [100000, '50k-100k'], [300000, '100k-300k']], 'mas-300k');
export const rangoVentasMes = (m) => tramo(m, [[5000, 'hasta-5k'], [10000, '5k-10k'], [30000, '10k-30k'], [100000, '30k-100k'], [500000, '100k-500k']], 'mas-500k');
export const rangoPuntos = (n) => tramo(n, [[1, '1'], [3, '2-3'], [10, '4-10']], 'mas-10');
export const rangoPayback = (meses, hayInversion) => !hayInversion ? 'sin-inversion' : meses === null ? 'mas-36' : tramo(meses, [[12, 'hasta-12'], [24, '13-24'], [36, '25-36']], 'mas-36');

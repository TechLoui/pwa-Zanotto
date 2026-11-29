// Converte Timestamps do Firestore em ISO string para a resposta JSON.
function convert(value) {
  if (value && typeof value.toDate === 'function') return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(convert);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, convert(v)]));
  }
  return value;
}

export const docToJson = (doc) => ({ id: doc.id, ...convert(doc.data()) });
export const toJson = convert;

// Datas de filtro (YYYY-MM-DD) no fuso de Brasília
export function inicioDoDia(ymd) {
  return ymd ? new Date(`${ymd}T00:00:00-03:00`) : null;
}
export function fimDoDia(ymd) {
  return ymd ? new Date(`${ymd}T23:59:59.999-03:00`) : null;
}

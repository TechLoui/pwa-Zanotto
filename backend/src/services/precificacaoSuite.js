/** Suite families are explicit: occupancy/property suffixes never change a rate. */
export const TIPOS_SUITE = Object.freeze({
  standard_gold: 'Suítes Standard e Gold',
  gold_master: 'Suítes Gold Master',
  presidencial: 'Suíte Presidencial',
  bangalo_colonial: 'Bangalô Colonial',
});

const normalizar = value => typeof value === 'string'
  ? value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim() : '';

function familia(label) {
  const name = normalizar(label).replace(/^suites?\s+/, '');
  if (name === 'gold master' || name === 'goldmaster') return 'gold_master';
  if (name === 'standard' || name === 'gold') return 'standard_gold';
  if (name === 'presidencial') return 'presidencial';
  if (name === 'bangalo colonial') return 'bangalo_colonial';
  return null;
}

/** A populated but unknown category must not be overridden by a room's name. */
export function tipoSuiteDoQuarto(quarto = {}) {
  if (quarto.tipo != null && (typeof quarto.tipo !== 'string' || quarto.tipo.trim())) {
    return typeof quarto.tipo === 'string' ? familia(quarto.tipo.split('|', 1)[0]) : null;
  }
  const recognized = new Set([quarto.nome, quarto.numero]
    .filter(value => typeof value === 'string')
    .map(value => familia(value.replace(/\s*(?:\(\s*\d+\s*\)|\s+\d+)\s*$/, '')))
    .filter(Boolean));
  return recognized.size === 1 ? [...recognized][0] : null;
}

import { regimeById } from '../data/ckti.js';
import { pressureFromPa } from '../units/pressure.js';

export function regimeLabel(id) {
  const point = regimeById(id);
  if (!point) return 'Режим не выбран';
  const pressure = String(pressureFromPa(point.pressureAbsPa, 'mpa')).replace('.', ',');
  return point.table + ' · ' + pressure + ' МПа абс. · ' + point.temperatureC + ' °C';
}

export function steelLabel(row) {
  if (!row?.steel) return '';
  const mark = row.note === 'star' ? ' *' : row.note === 'also15h' ? ' (примечание)' : '';
  return row.steel + mark;
}

export function variantSummary(summary) {
  if (!summary?.ckti) return '';
  return ' · ' + [regimeById(summary.ckti.regimeId)?.table, summary.ckti.steel].filter(Boolean).join(' · ');
}

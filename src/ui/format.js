import { metersToMillimeters } from '../units/length.js';

export function number(value, digits = 2) {
  if (!Number.isFinite(value)) throw new RangeError('Число вне диапазона отображения.');
  if (Math.abs(value) >= 1e9 || (value !== 0 && Math.abs(value) < 10 ** -digits)) {
    return value.toExponential(3).replace('.', ',');
  }
  return value.toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function mm(value) {
  return metersToMillimeters(value).toLocaleString('ru-RU', { maximumFractionDigits: 3, useGrouping: false });
}

export function pipeSize(row) {
  return mm(row.outerDiameterM) + ' × ' + mm(row.wallThicknessM);
}

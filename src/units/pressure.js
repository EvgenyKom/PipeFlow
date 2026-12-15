import { finiteNumber, finiteResult } from './numbers.js';

// Идентификаторы формы Legacy. kgf обозначает кгс/см².
const pascalsPerUnit = new Map([
  ['pa', 1],
  ['kpa', 1_000],
  ['bar', 100_000],
  ['mpa', 1_000_000],
  ['kgf', 98_066.5],
]);

function factor(unit) {
  const scale = pascalsPerUnit.get(unit);
  if (scale === undefined) {
    throw new RangeError('Неизвестная единица давления.');
  }
  return scale;
}

// Изменение единицы сохраняет тип давления.
export function pressureToPa(value, unit) {
  return finiteResult(finiteNumber(value) * factor(unit));
}

export function pressureFromPa(pressurePa, unit) {
  return finiteResult(finiteNumber(pressurePa) / factor(unit));
}

function positivePressure(pressurePa) {
  if (finiteNumber(pressurePa) <= 0) {
    throw new RangeError('Абсолютное и атмосферное давления должны быть положительными.');
  }
  return pressurePa;
}

// Для разрежения pressureGaugePa может быть отрицательным.
export function gaugeToAbsolutePa({ pressureGaugePa, atmosphericPressurePa }) {
  const sum = finiteNumber(pressureGaugePa) + positivePressure(atmosphericPressurePa);
  return positivePressure(finiteResult(sum));
}

export function absoluteToGaugePa({ pressureAbsPa, atmosphericPressurePa }) {
  return positivePressure(pressureAbsPa) - positivePressure(atmosphericPressurePa);
}

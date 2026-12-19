import { parseNumber } from '../projects/fields.js';
import { pressureFromPa, pressureToPa } from '../units/pressure.js';
import { pressureUnits } from './labels.js';

// Старые линии в кПа показываем в МПа, не переписывая их исходные данные.
export function displayGauge(values) {
  if (values.unit !== 'kpa') return values;
  const gauge = parseNumber(values.pressure);
  let pressure = values.pressure;
  if (Number.isFinite(gauge)) {
    const converted = gauge / 1000;
    pressure = converted === 0 && gauge !== 0
      ? String(gauge).replace(/e(-?\d+)$/, (_, exponent) => 'e' + (Number(exponent) - 3))
      : String(converted).replace('.', ',');
  }
  return { ...values, unit: 'mpa', pressure };
}

export function displayPressures(values, pressureAbsPa) {
  const { unit, pressure } = displayGauge(values);
  return {
    label: pressureUnits[unit],
    gauge: pressure,
    atmosphere: pressureFromPa(pressureToPa(parseNumber(values.atm), 'kpa'), unit),
    absolute: pressureFromPa(pressureAbsPa, unit),
  };
}

import { expect, test } from 'vitest';
import { cases } from '../fixtures/legacy/cases.json';
import oldCalculation from '../fixtures/projects/calculation-v1.json';
import {
  pressureToPa, pressureFromPa, gaugeToAbsolutePa, absoluteToGaugePa,
} from '../../src/units/pressure.js';
import { celsiusToKelvin } from '../../src/units/temperature.js';
import { millimetersToMeters } from '../../src/units/length.js';
import { tonnesPerHourToKgPerSecond, cubicMetersPerSecondToPerHour } from '../../src/units/flow.js';

// Десятичная запятая относится к формату снимка, а не к модулю единиц.
const readNumber = text => Number(text.replace(',', '.'));

test.each(cases.filter(row => !row.expected.error))('$id · сопоставление единиц со снимком 2.7', ({ input, expected }) => {
  const { atm, pressure, unit, temp, mode, flow } = input.inputs;
  const pressureAbsPa = gaugeToAbsolutePa({
    pressureGaugePa: pressureToPa(readNumber(pressure), unit),
    atmosphericPressurePa: pressureToPa(readNumber(atm), 'kpa'),
  });
  expect(pressureFromPa(pressureAbsPa, 'mpa')).toBeCloseTo(expected.pressureAbsMPa, 12);
  if (mode === 'pt') {
    expect(celsiusToKelvin(readNumber(temp))).toBeCloseTo(expected.temperatureK, 12);
  }

  // Используем готовое свойство из снимка, не вычисляя IF97.
  const volumeFlowM3S = tonnesPerHourToKgPerSecond(readNumber(flow)) * expected.specificVolumeM3Kg;
  expect(cubicMetersPerSecondToPerHour(volumeFlowM3S) / expected.volumeFlowM3H).toBeCloseTo(1, 12);
  if (expected.selected) {
    const [outerMm, wallMm] = expected.selected.split('x').map(Number);
    const innerM = millimetersToMeters(outerMm) - 2 * millimetersToMeters(wallMm);
    expect(innerM).toBeCloseTo(millimetersToMeters(expected.selectedInnerMm), 12);
  }
});

test('формат v1 · абсолютное давление уже включает атмосферу', () => {
  const { pressureType, pressure, unit, atm } = oldCalculation.inputs;
  expect(pressureType).toBe('absolute');
  const pressureAbsPa = pressureToPa(readNumber(pressure), unit);
  const atmosphericPressurePa = pressureToPa(readNumber(atm), 'kpa');
  const pressureGaugePa = absoluteToGaugePa({ pressureAbsPa, atmosphericPressurePa });
  expect(pressureFromPa(pressureGaugePa, 'kgf')).toBeCloseTo(4, 12);
  expect(gaugeToAbsolutePa({ pressureGaugePa, atmosphericPressurePa })).toBe(493591);
});

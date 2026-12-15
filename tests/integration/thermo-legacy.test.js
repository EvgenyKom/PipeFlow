import { expect, test } from 'vitest';
import { waterSteamProperties } from '../../src/thermo/waterSteam.js';
import { gaugeToAbsolutePa, pressureToPa } from '../../src/units/pressure.js';
import { celsiusToKelvin } from '../../src/units/temperature.js';
import { cases } from '../fixtures/legacy/cases.json';

const phases = {
  liquid: 'Вода, жидкая фаза',
  vapor: 'Пар, газовая фаза',
  supercritical: 'Сверхкритическая среда, область 2',
  satLiquid: 'Насыщенная вода',
  satSteam: 'Насыщенный пар',
};

const readNumber = text => Number(text.replace(',', '.'));

test.each(cases.filter(row => !row.expected.error))('$id · свойства по исходным полям', ({ input, expected }) => {
  const { mode, pressure, unit, atm, temp } = input.inputs;
  const pressureAbsPa = gaugeToAbsolutePa({
    pressureGaugePa: pressureToPa(readNumber(pressure), unit),
    atmosphericPressurePa: pressureToPa(readNumber(atm), 'kpa'),
  });
  const state = Object.freeze({ mode, pressureAbsPa, temperatureK: celsiusToKelvin(readNumber(temp)) });
  const result = waterSteamProperties(state);
  expect(result).toEqual(waterSteamProperties(state));
  expect(result).toMatchObject({ pressureAbsPa, region: expected.region, thermoVersion: 'if97-1.0.0' });
  expect(phases[result.phase]).toBe(expected.phase);
  for (const key of ['temperatureK', 'specificVolumeM3Kg', 'densityKgM3']) {
    expect(Math.abs(result[key] - expected[key])).toBeLessThanOrEqual(Math.max(1e-12, expected[key] * 1e-10));
  }
});

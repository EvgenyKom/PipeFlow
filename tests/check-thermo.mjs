// Сравнение с локальным образцом. Для запуска Vitest сам HTML не нужен.
import assert from 'node:assert/strict';
import { createLegacy } from './legacy-harness.mjs';
import { waterSteamProperties, ThermoError } from '../src/thermo/waterSteam.js';
import { region1Terms, region2Terms } from '../src/thermo/if97/coefficients.js';
import { saturationPressureMPa } from '../src/thermo/if97/saturation.js';

const legacy = createLegacy();
assert.deepEqual(structuredClone(legacy.region1), region1Terms);
assert.deepEqual(structuredClone(legacy.region2), region2Terms);

const errors = [
  ['Абсолютное давление', 'PRESSURE_OUT_OF_RANGE'],
  ['Температура должна', 'TEMPERATURE_OUT_OF_RANGE'],
  ['Точка на линии', 'AMBIGUOUS_SATURATION'],
  ['Этот режим попадает', 'UNSUPPORTED_IF97_REGION'],
  ['Для насыщения', 'SATURATION_PRESSURE_OUT_OF_RANGE'],
];
const counts = { calculated: 0, rejected: 0 };
const phaseLabels = {
  liquid: 'Вода, жидкая фаза',
  vapor: 'Пар, газовая фаза',
  supercritical: 'Сверхкритическая среда, область 2',
  satLiquid: 'Насыщенная вода',
  satSteam: 'Насыщенный пар',
};
let maxRelative = 0;

function compare(mode, celsius, pressureAbsPa) {
  const input = { mode, temperatureK: celsius + 273.15, pressureAbsPa };
  const label = JSON.stringify(input);
  let expected;
  try {
    expected = legacy.properties(celsius, pressureAbsPa / 1e6, mode);
  } catch (error) {
    const code = errors.find(([prefix]) => error.message.startsWith(prefix))?.[1];
    assert.ok(code, error.message);
    assert.throws(() => waterSteamProperties(input),
      failure => failure instanceof ThermoError && failure.code === code, label);
    counts.rejected++;
    return;
  }
  const actual = waterSteamProperties(input);
  assert.equal(actual.region, expected.region, label);
  assert.equal(phaseLabels[actual.phase], expected.phase, label);
  for (const [value, reference] of [
    [actual.temperatureK, expected.T],
    [actual.specificVolumeM3Kg, expected.v],
    [actual.densityKgM3, expected.rho],
  ]) {
    assert.ok(Math.abs(value - reference) <= Math.max(1e-12, 1e-10 * reference), label);
    maxRelative = Math.max(maxRelative, Math.abs(value / reference - 1));
  }
  counts.calculated++;
}

// Входы заданы в Па. В Legacy передаётся та же величина в МПа.
const pressures = [
  611, 611.212677444, 1000, 3500, 101325, 493591, 1e6, 3e6, 10e6, 16e6,
  16529164.252604477, 17e6, 20e6, 22.064e6, 25e6, 30e6, 50e6, 80e6, 100e6, 100000001,
];
for (const p of pressures) {
  for (let t = -5; t <= 805; t += 5) compare('pt', t, p);
  for (const mode of ['satLiquid', 'satSteam']) compare(mode, 0, p);
}
for (let t = 0; t <= 350; t += 5) {
  const sat = legacy.psat(t + 273.15);
  assert.equal(saturationPressureMPa(t + 273.15), sat);
  const delta = Math.max(1e-8, sat * 1e-5);
  for (const sign of [-1, 0, 1]) compare('pt', t, (sat + sign * delta) * 1e6);
}
console.log('Совпали все 77 троек коэффициентов и показателей областей 1 и 2.');
console.log('Сравнение с Legacy 2.7', { ...counts, maxRelative });

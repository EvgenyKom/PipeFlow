import { expect, test } from 'vitest';
import { waterSteamProperties, ThermoError } from '../../src/thermo/waterSteam.js';
import { boundary23PressurePa, maxSaturationPa } from '../../src/thermo/if97/boundaries.js';
import { saturationPressureMPa, saturationTemperatureK } from '../../src/thermo/if97/saturation.js';
import ref from '../fixtures/if97/reference.json';

function pt(temperatureK, pressureAbsPa) {
  return waterSteamProperties({ mode: 'pt', temperatureK, pressureAbsPa });
}

function expectError(state, code, field) {
  const run = () => waterSteamProperties(state);
  expect(run).toThrow(ThermoError);
  expect(run).toThrow(expect.objectContaining({ code, field }));
}

test.each(ref.volume)('IAPWS, табл. $table · $temperatureK К и $pressureAbsMPa МПа', row => {
  const result = pt(row.temperatureK, row.pressureAbsMPa * 1e6);
  expect(result.region).toBe(row.region);
  expect(Math.abs(result.specificVolumeM3Kg / row.expectedM3Kg - 1)).toBeLessThanOrEqual(1e-8);
  expect(result.densityKgM3 * result.specificVolumeM3Kg).toBeCloseTo(1, 14);
});

test.each(ref.saturationTemperature)('Температура насыщения в режиме P–T при $pressureAbsMPa МПа абс.', row => {
  for (const temperatureK of [300, 700]) {
    expect(pt(temperatureK, row.pressureAbsMPa * 1e6).saturationTemperatureK).toBeCloseTo(row.expectedK, 5);
  }
});

test('Справочная температура ограничена диапазоном насыщения приложения', () => {
  expect(pt(300, maxSaturationPa).saturationTemperatureK).toBeCloseTo(623.15, 6);
  expect(pt(300, maxSaturationPa + 1).saturationTemperatureK).toBeNull();
  expect(pt(800, 25e6).saturationTemperatureK).toBeNull();
});

test.each(ref.saturationPressure)('IAPWS, табл. 35 · $temperatureK К', row => {
  expect(Math.abs(saturationPressureMPa(row.temperatureK) / row.expectedMPa - 1)).toBeLessThanOrEqual(1e-8);
});

test.each(ref.saturationTemperature)('IAPWS, табл. 36 · $pressureAbsMPa МПа', row => {
  const pressureAbsPa = row.pressureAbsMPa * 1e6;
  for (const mode of ['satLiquid', 'satSteam']) {
    const result = waterSteamProperties({ mode, pressureAbsPa });
    expect(Math.abs(result.temperatureK - row.expectedK)).toBeLessThanOrEqual(1e-5);
  }
});

test('IAPWS, раздел 4 · контрольная точка B23', () => {
  // 16,5291643 МПа, допуск по последнему опубликованному знаку.
  expect(Math.abs(boundary23PressurePa(623.15) - 16529164.3)).toBeLessThanOrEqual(0.05);
});

test.each([273.15, 275, 300, 373.15, 500, 600, 623.15])('обратимость Ts(Ps) при %f К', t => {
  expect(saturationTemperatureK(saturationPressureMPa(t))).toBeCloseTo(t, 9);
});

test.each([275, 373.15, 623.15])('границы допуска насыщения при %f К', temperatureK => {
  const p = saturationPressureMPa(temperatureK) * 1e6;
  const delta = Math.max(0.01, p * 1e-5);
  for (const offset of [-0.999, 0, 0.999]) {
    expectError({ mode: 'pt', temperatureK, pressureAbsPa: p + offset * delta },
      'AMBIGUOUS_SATURATION', 'state');
  }
  expect(pt(temperatureK, p - 1.001 * delta).region).toBe(2);
  expect(pt(temperatureK, p + 1.001 * delta).region).toBe(1);
});

test.each([623.1501, 640, 647.096, 700, 863.149])('обе стороны B23 при %f К', temperatureK => {
  const p = boundary23PressurePa(temperatureK);
  expect(pt(temperatureK, p - 1).region).toBe(2);
  expect(pt(temperatureK, p).region).toBe(2);
  expectError({ mode: 'pt', temperatureK, pressureAbsPa: p + 1 }, 'UNSUPPORTED_IF97_REGION', 'state');
});

test('верхняя граница области 1 и переход к области 3', () => {
  expect(pt(623.15, 20e6).region).toBe(1);
  expect(() => pt(623.1501, 20e6)).toThrow(expect.objectContaining({ details: { region: 3 } }));
  expect(() => pt(647.096, 22.064e6)).toThrow(expect.objectContaining({ code: 'UNSUPPORTED_IF97_REGION' }));
  expect(pt(863.15, 100e6).region).toBe(2);
});

test('граничные значения P–T и обозначение сверхкритического состояния в Legacy', () => {
  expect(pt(273.15, 100e6).phase).toBe('liquid');
  expect(pt(1073.15, 611.212677444).phase).toBe('vapor');
  expect(pt(1073.15, 100e6).phase).toBe('supercritical');
  expect(pt(700, 22063999).phase).toBe('vapor');
  expect(pt(700, 22064000).phase).toBe('supercritical');
});

test.each([611.212677444, 1e6, 16529164.252604477])('две ветви насыщения при %f Па', pressureAbsPa => {
  const water = waterSteamProperties({ mode: 'satLiquid', pressureAbsPa, temperatureK: 300 });
  const steam = waterSteamProperties({ mode: 'satSteam', pressureAbsPa });
  expect(water.temperatureK).toBe(steam.temperatureK);
  expect(water).toMatchObject({ region: 1, phase: 'satLiquid' });
  expect(steam).toMatchObject({ region: 2, phase: 'satSteam' });
  expect(water.densityKgM3).toBeGreaterThan(steam.densityKgM3);
  expect(water.specificVolumeM3Kg).toBeLessThan(steam.specificVolumeM3Kg);
});

test.each(['satLiquid', 'satSteam'])('%s · отказ выше Ps(623,15 К)', mode => {
  expectError({ mode, pressureAbsPa: 16529164.253 }, 'SATURATION_PRESSURE_OUT_OF_RANGE', 'pressureAbsPa');
});

test.each([0, -1, 611.212677443, 100000001, NaN, Infinity, null, undefined, '100000'])(
  'недопустимое давление %s', pressureAbsPa => {
    for (const mode of ['pt', 'satLiquid', 'satSteam']) {
      expectError({ mode, pressureAbsPa, temperatureK: 300 }, 'PRESSURE_OUT_OF_RANGE', 'pressureAbsPa');
    }
  },
);

test.each([273.14999, 1073.15001, NaN, Infinity, null, undefined, '300'])(
  'недопустимая температура %s', temperatureK => {
    expectError({ mode: 'pt', pressureAbsPa: 1e6, temperatureK }, 'TEMPERATURE_OUT_OF_RANGE', 'temperatureK');
  },
);

test.each([null, {}, { mode: 'wetSteam', pressureAbsPa: 1e6 }])('отказ при неизвестном режиме %j', state => {
  expectError(state, 'UNKNOWN_STATE_MODE', 'mode');
});

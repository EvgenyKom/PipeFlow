import { expect, test } from 'vitest';
import { calculatePipeline } from '../../src/api/index.js';
import { waterSteamProperties } from '../../src/thermo/waterSteam.js';
import velocities from '../../src/data/velocities.json';

// NISTIR 5078, таблица 2. МПа абс., °C, кг/м³ для жидкости и пара.
// Пороги сравнения моделей приведены в docs/verification.md.
const saturation = [
  [0.001, 6.97, 999.86, 0.007741],
  [0.01, 45.806, 989.83, 0.068166],
  [0.1, 99.606, 958.63, 0.59034],
  [0.2, 120.21, 942.94, 1.1291],
  [0.5, 151.831, 915.29, 2.668],
  [1, 179.878, 887.13, 5.145],
  [10, 310.997, 688.42, 55.463],
  [15, 342.155, 603.52, 96.727],
  [16, 347.355, 584.99, 107.42],
];

test.each(saturation)('NIST-02 · обе ветви насыщения при %s МПа', (p, t, liquid, steam) => {
  for (const [mode, density] of [['satLiquid', liquid], ['satSteam', steam]]) {
    const result = waterSteamProperties({ mode, pressureAbsPa: p * 1e6 });
    expect(result.phase).toBe(mode);
    expect(Math.abs(result.temperatureK - 273.15 - t)).toBeLessThan(0.01);
    expect(Math.abs(result.densityKgM3 / density - 1)).toBeLessThan(0.0003);
  }
});

test.each([[20, 998.17, 'liquid'], [40, 992.18, 'liquid'], [50, 0.067263, 'vapor']])(
  'NIST-03 · 0,01 МПа и %s °C', (t, density, phase) => {
    const result = waterSteamProperties({ mode: 'pt', pressureAbsPa: 10000, temperatureK: t + 273.15 });
    expect(result.phase).toBe(phase);
    expect(Math.abs(result.densityKgM3 / density - 1)).toBeLessThan(0.0003);
  },
);

const request = {
  schemaVersion: 1, purposeId: 'custom', catalogId: 'sto-747-all', massFlowKgS: 350,
  velocityRange: { minMS: 2, maxMS: 3 },
};

// Независимые значения из табличного v (IAPWS R7-97, таблицы 5 и 15).
test.each([
  [3000000, 350, 2, 3, 0.350753088, 0.385829281, 0.472542433, 2.68281852],
  [3500, 0.1, 20, 35, 3.94913866, 0.379028816, 0.501407993, 30.20592747],
])('CHAIN · 300 К, %s Па, от свойств до автоподбора', (pressureAbsPa, massFlowKgS, minMS, maxMS, q, lo, hi, speed) => {
  const result = calculatePipeline({
    ...request, state: { mode: 'pt', pressureAbsPa, temperatureK: 300 }, massFlowKgS, velocityRange: { minMS, maxMS },
  });
  expect(result.ok).toBe(true);
  expect(result.applicability).toBe('notVerified');
  expect(result.selected.pipeId).toBe('426x9');
  expect(result.rows.filter(row => row.velocityAccepted).map(row => row.pipeId)).toEqual(['426x9']);
  for (const [value, expected] of [[result.volumeFlowM3S, q], [result.diameterRange.minM, lo],
    [result.diameterRange.maxM, hi], [result.selected.velocityMS, speed]]) {
    expect(Math.abs(value / expected - 1)).toBeLessThan(1e-8);
  }
});

// Матрица фактической диагностики. Не задаёт новых ограничений для назначений.
const groups = {
  water: ['netPressure', 'netSuction', 'feed', 'cond', 'wpuSuction', 'wpuPressure',
    'makeSuction', 'makePressure', 'recirc', 'waterAux', 'waterSuction', 'drain'],
  steam: ['freshHigh', 'freshOther', 'super', 'hotReheat', 'coldReheat', 'lowSteam', 'rou', 'extraction'],
  saturated: ['saturated'], custom: ['custom'],
};
const states = [
  ['liquid', { mode: 'pt', pressureAbsPa: 1e6, temperatureK: 300 }, 'steam'],
  ['satLiquid', { mode: 'satLiquid', pressureAbsPa: 1e6 }, 'steam'],
  ['vapor', { mode: 'pt', pressureAbsPa: 1e6, temperatureK: 600 }, 'water'],
  ['satSteam', { mode: 'satSteam', pressureAbsPa: 1e6 }, 'water'],
  ['supercritical', { mode: 'pt', pressureAbsPa: 25e6, temperatureK: 800 }, 'water'],
];

test('PURPOSE · матрица охватывает все назначения ровно один раз', () => {
  expect(Object.values(groups).flat().sort()).toEqual(velocities.purposes.map(x => x.id).sort());
});

for (const [phase, state, mismatch] of states) {
  test.each(Object.values(groups).flat())('PURPOSE · ' + phase + ' · %s', purposeId => {
    const result = calculatePipeline({ ...request, state, purposeId });
    expect(result.state.phase).toBe(phase);
    expect(result.applicability).toBe('notVerified');
    const warnings = [];
    if (groups[mismatch].includes(purposeId)) warnings.push('PURPOSE_PHASE_MISMATCH');
    if (purposeId === 'super' && phase === 'satSteam') warnings.push('SUPERHEATED_STEAM_REQUIRED');
    if (groups.steam.includes(purposeId) && phase === 'supercritical') warnings.push('SUPERCRITICAL_STEAM_PURPOSE');
    if (purposeId === 'saturated' && phase !== 'satSteam') warnings.push('SATURATED_STEAM_REQUIRED');
    if (phase === 'satLiquid') warnings.push('SATURATED_LIQUID_FLASHING');
    if (purposeId === 'drain') warnings.push('GRAVITY_FLOW_NOT_CALCULATED');
    expect(result.warnings.map(x => x.code)).toEqual(warnings);
  });
}
